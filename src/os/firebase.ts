import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  runTransaction,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AuditLogEvent,
  DemoRefund,
  DemoTransaction,
  DemoWalletState,
  WalletLedgerEntry,
} from './types.ts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;
let connectionChecked = false;

export function getFirebaseServices(): {
  app: FirebaseApp;
  db: Firestore;
  auth: Auth;
} | null {
  try {
    if (typeof window === 'undefined') return null;
    if (!app) {
      app = initializeApp(firebaseConfig);
      db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
      auth = getAuth(app);
    }
    return { app: app!, db: db!, auth: auth! };
  } catch {
    return null;
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<{
  reachable: boolean;
  message: string;
}> {
  const services = getFirebaseServices();
  if (!services) {
    return { reachable: false, message: 'Firebase Web SDK unavailable in current runtime.' };
  }
  if (!connectionChecked) {
    connectionChecked = true;
    try {
      await getDocFromServer(doc(services.db, 'test', 'connection'));
      return { reachable: true, message: 'Connected to Cloud Firestore.' };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('the client is offline')) {
        return {
          reachable: false,
          message: 'Firestore offline — verify Firebase configuration.',
        };
      }
      // Permission denied before login is expected because test/connection requires auth
      return {
        reachable: true,
        message: 'Firestore endpoint reachable (authentication required for cloud sync).',
      };
    }
  }
  return { reachable: true, message: 'Firestore connection initialized.' };
}

export async function signInWithGoogleFirebase(): Promise<User | null> {
  const services = getFirebaseServices();
  if (!services) return null;
  const provider = new GoogleAuthProvider();
  const res = await signInWithPopup(services.auth, provider);
  return res.user;
}

export async function signOutFirebase(): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;
  await signOut(services.auth);
}

function sanitizeId(raw: string, fallback: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean.length > 0 ? clean : fallback;
}

export async function syncWorkspaceAndWalletOnSignIn(
  user: User,
  wallet: DemoWalletState
): Promise<void> {
  const services = getFirebaseServices();
  if (!services || !user.emailVerified) return;

  const workspaceId = sanitizeId(`ws_${user.uid}`, 'ws_default');
  const profilePath = `users/${user.uid}/private/profile`;
  const workspacePath = `workspaces/${workspaceId}`;
  const walletPath = `workspaces/${workspaceId}/wallet/primary`;

  try {
    await runTransaction(services.db, async (tx) => {
      const profileRef = doc(services.db, 'users', user.uid, 'private', 'profile');
      const wsRef = doc(services.db, 'workspaces', workspaceId);
      const wRef = doc(services.db, 'workspaces', workspaceId, 'wallet', 'primary');

      const [profileSnap, wsSnap, wSnap] = await Promise.all([
        tx.get(profileRef),
        tx.get(wsRef),
        tx.get(wRef),
      ]);

      if (!profileSnap.exists()) {
        tx.set(profileRef, {
          uid: user.uid,
          email: (user.email ?? 'demo@quickpay.local').slice(0, 200),
          displayName: (user.displayName ?? 'Demo Administrator').slice(0, 120),
          role: 'demo_admin',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!wsSnap.exists()) {
        tx.set(wsRef, {
          ownerUid: user.uid,
          businessName: 'Acme Commerce',
          merchantId: 'ACME-IND-001',
          country: 'India',
          currency: 'INR',
          timezone: 'Asia/Kolkata',
          mode: 'DEMO',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!wSnap.exists()) {
        tx.set(wRef, {
          ownerUid: user.uid,
          balancePaise: wallet.balancePaise,
          merchantTestLedgerPaise: wallet.merchantTestLedgerPaise,
          totalCreditsPaise: wallet.totalCreditsPaise,
          totalDebitsPaise: wallet.totalDebitsPaise,
          totalRefundsPaise: wallet.totalRefundsPaise,
          txCount: wallet.txCount,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${profilePath} | ${workspacePath} | ${walletPath}`);
  }
}

export async function syncWalletOperationToFirestore(params: {
  user: User;
  wallet: DemoWalletState;
  ledgerEntry?: WalletLedgerEntry;
  payment?: DemoTransaction;
  refund?: DemoRefund;
  auditEvent?: AuditLogEvent;
}): Promise<void> {
  const services = getFirebaseServices();
  if (!services || !params.user.emailVerified) return;

  const uid = params.user.uid;
  const workspaceId = sanitizeId(`ws_${uid}`, 'ws_default');
  const walletPath = `workspaces/${workspaceId}/wallet/primary`;

  try {
    await setDoc(
      doc(services.db, 'workspaces', workspaceId, 'wallet', 'primary'),
      {
        ownerUid: uid,
        balancePaise: params.wallet.balancePaise,
        merchantTestLedgerPaise: params.wallet.merchantTestLedgerPaise,
        totalCreditsPaise: params.wallet.totalCreditsPaise,
        totalDebitsPaise: params.wallet.totalDebitsPaise,
        totalRefundsPaise: params.wallet.totalRefundsPaise,
        txCount: params.wallet.txCount,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    if (params.ledgerEntry) {
      const e = params.ledgerEntry;
      const entryId = sanitizeId(e.ledgerRef, e.id);
      await setDoc(doc(services.db, 'workspaces', workspaceId, 'walletLedger', entryId), {
        ownerUid: uid,
        ledgerRef: entryId,
        entryType: e.entryType,
        amountPaise: e.amountPaise,
        balanceBeforePaise: e.balanceBeforePaise,
        balanceAfterPaise: e.balanceAfterPaise,
        description: e.description.slice(0, 240),
        relatedPaymentRef: e.relatedPaymentRef.slice(0, 80),
        idempotencyKey: e.idempotencyKey.slice(0, 100),
        status: e.status,
        actor: e.actor.slice(0, 120),
        createdAt: serverTimestamp(),
      });
    }

    if (params.payment) {
      const p = params.payment;
      const payId = sanitizeId(p.txnid, p.id);
      await setDoc(doc(services.db, 'workspaces', workspaceId, 'simulatedPayments', payId), {
        ownerUid: uid,
        idempotencyKey: p.idempotencyKey.slice(0, 100),
        qpTxnId: payId,
        orderId: p.orderId.slice(0, 80),
        customerName: p.customerName.slice(0, 120),
        amountPaise: p.amountPaise,
        currency: 'INR',
        method: p.method,
        provider: p.provider,
        fundingMode: p.fundingMode,
        status: p.status,
        settlementStatus: p.settlementStatus,
        description: p.description.slice(0, 240),
        failureReason: p.failureReason.slice(0, 200),
        createdAt: serverTimestamp(),
      });
    }

    if (params.refund) {
      const r = params.refund;
      const refId = sanitizeId(r.refundRef, r.id);
      await setDoc(doc(services.db, 'workspaces', workspaceId, 'refunds', refId), {
        ownerUid: uid,
        refundRef: refId,
        qpTxnId: r.txnid.slice(0, 80),
        amountPaise: r.amountPaise,
        fundingMode: r.fundingMode,
        status: r.status,
        reason: r.reason.slice(0, 240),
        createdAt: serverTimestamp(),
      });
    }

    if (params.auditEvent) {
      const a = params.auditEvent;
      const aId = sanitizeId(a.eventId, a.id);
      await setDoc(doc(services.db, 'workspaces', workspaceId, 'auditLogs', aId), {
        ownerUid: uid,
        eventId: aId,
        eventType: a.eventType.slice(0, 64),
        actor: a.actor.slice(0, 120),
        reference: a.reference.slice(0, 100),
        summary: a.summary.slice(0, 300),
        beforeValue: (a.beforeValue ?? '').slice(0, 200),
        afterValue: (a.afterValue ?? '').slice(0, 200),
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, walletPath);
  }
}
