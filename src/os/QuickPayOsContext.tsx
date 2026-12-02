import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  getFirebaseServices,
  signInWithGoogleFirebase,
  signOutFirebase,
  syncWalletOperationToFirestore,
  syncWorkspaceAndWalletOnSignIn,
  testFirestoreConnection,
} from './firebase.ts';
import {
  loadPersistedOsState,
  savePersistedOsState,
} from './persistence.ts';
import { createInitialOsState } from './seedData.ts';
import {
  addRoutingRule,
  addTestMoney,
  computeRoutingRecommendation,
  resetAllDemoData,
  resetWalletOnly,
  restoreSampleTransactions,
  reviewReconciliationException,
  runReconciliationPass,
  simulatePayment,
  simulateRefund,
  toggleRoutingRule,
  updateDisputeStatus,
  type SimulatePaymentInput,
  type SimulatePaymentResult,
  type WalletTopupResult,
} from './storeEngine.ts';
import type {
  DemoUserSession,
  DisputeStatus,
  PaymentMethod,
  ProviderName,
  QuickPayOsState,
  ReconciliationException,
  RoutingRecommendationLog,
  RoutingRule,
  RoutingStrategy,
} from './types.ts';

interface ToastBanner {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface QuickPayOsContextValue {
  ready: boolean;
  state: QuickPayOsState;
  session: DemoUserSession;
  firebaseStatus: { reachable: boolean; message: string };
  toast: ToastBanner | null;
  dismissToast: () => void;
  notify: (tone: ToastBanner['tone'], message: string) => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  handleAddTestMoney: (input: {
    amountInr: number;
    description: string;
    referenceNote?: string;
    idempotencyKey: string;
  }) => WalletTopupResult;
  handleSimulatePayment: (
    input: Omit<SimulatePaymentInput, 'actor'>
  ) => SimulatePaymentResult;
  handleSimulateRefund: (input: {
    transactionId: string;
    amountInr: number;
    reason: string;
    forceStatus?: 'Requested' | 'Processing' | 'Successful' | 'Failed';
  }) => ReturnType<typeof simulateRefund>;
  handleRunRouting: (input: {
    method: PaymentMethod;
    amountPaise: number;
    strategy: RoutingStrategy;
  }) => RoutingRecommendationLog;
  handleToggleRoutingRule: (ruleId: string) => void;
  handleAddRoutingRule: (rule: Omit<RoutingRule, 'id'>) => void;
  handleToggleProvider: (provider: ProviderName) => void;
  handleRunReconciliation: (timeWindowMinutes: number) => void;
  handleReviewReconciliation: (input: {
    exceptionId: string;
    reviewStatus: ReconciliationException['reviewStatus'];
    reviewerNote: string;
  }) => void;
  handleUpdateDispute: (input: {
    disputeId: string;
    status: DisputeStatus;
    evidenceStatus: 'Pending upload' | 'Uploaded (Demo)' | 'Accepted' | 'Not required';
    notes: string;
  }) => void;
  handleResetWalletOnly: () => void;
  handleResetAllDemo: () => void;
  handleRestoreSampleTxns: () => void;
}

const QuickPayOsContext = createContext<QuickPayOsContextValue | null>(null);

const DEFAULT_LOCAL_SESSION: DemoUserSession = {
  mode: 'local_demo',
  uid: null,
  displayName: 'Demo Administrator',
  email: 'demo.admin@acme-commerce.example',
  role: 'Demo Administrator',
  emailVerified: false,
};

export const QuickPayOsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<QuickPayOsState>(() => createInitialOsState());
  const [session, setSession] = useState<DemoUserSession>(DEFAULT_LOCAL_SESSION);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseStatus, setFirebaseStatus] = useState<{
    reachable: boolean;
    message: string;
  }>({
    reachable: false,
    message: 'Checking Firebase configuration...',
  });
  const [toast, setToast] = useState<ToastBanner | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const notify = useCallback((tone: ToastBanner['tone'], message: string) => {
    setToast({ id: String(Date.now()), tone, message });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  // Load persisted IndexedDB state on mount
  useEffect(() => {
    let active = true;
    loadPersistedOsState().then((persisted) => {
      if (!active) return;
      if (persisted) {
        setState(persisted);
      } else {
        const fresh = createInitialOsState();
        setState(fresh);
        savePersistedOsState(fresh);
      }
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Initialize Firebase startup check + Auth listener
  useEffect(() => {
    testFirestoreConnection().then(setFirebaseStatus);
    const services = getFirebaseServices();
    if (!services) return;
    const unsub = onAuthStateChanged(services.auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setSession({
          mode: 'firebase_google',
          uid: user.uid,
          displayName: user.displayName ?? 'Signed-in Merchant User',
          email: user.email ?? '',
          role: 'Demo Administrator',
          emailVerified: user.emailVerified,
        });
        if (user.emailVerified) {
          try {
            await syncWorkspaceAndWalletOnSignIn(user, stateRef.current.wallet);
          } catch (err) {
            console.warn('Firestore workspace sync deferred:', err);
          }
        }
      } else {
        setSession(DEFAULT_LOCAL_SESSION);
      }
    });
    return () => unsub();
  }, []);

  const commitState = useCallback((next: QuickPayOsState) => {
    stateRef.current = next;
    setState(next);
    void savePersistedOsState(next);
  }, []);

  const actorLabel =
    session.mode === 'firebase_google'
      ? `${session.displayName} (${session.email})`
      : 'Demo Administrator (Local Demo)';

  const signInWithGoogle = useCallback(async () => {
    try {
      const user = await signInWithGoogleFirebase();
      if (user) {
        notify('success', `Signed in with Google (${user.email ?? user.uid}). Cloud Firestore sync enabled.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in popup was cancelled or blocked.';
      notify('error', msg);
    }
  }, [notify]);

  const signOutUser = useCallback(async () => {
    await signOutFirebase();
    setSession(DEFAULT_LOCAL_SESSION);
    notify('info', 'Signed out of Firebase Auth. Switched to Local Demo Session.');
  }, [notify]);

  const handleAddTestMoney = useCallback(
    (input: {
      amountInr: number;
      description: string;
      referenceNote?: string;
      idempotencyKey: string;
    }) => {
      const res = addTestMoney(stateRef.current, { ...input, actor: actorLabel });
      if (!res.ok) {
        notify('error', res.error ?? 'Failed to add test money.');
        return res;
      }
      if (res.duplicate) {
        notify('info', 'Duplicate top-up request ignored by idempotency guard.');
        return res;
      }
      commitState(res.state);
      if (firebaseUser) {
        void syncWalletOperationToFirestore({
          user: firebaseUser,
          wallet: res.state.wallet,
          ledgerEntry: res.ledgerEntry,
          auditEvent: res.auditEvent,
        }).catch(() => {});
      }
      notify('success', `Added test money cleanly. New balance updated.`);
      return res;
    },
    [actorLabel, commitState, firebaseUser, notify]
  );

  const handleSimulatePayment = useCallback(
    (input: Omit<SimulatePaymentInput, 'actor'>) => {
      const res = simulatePayment(stateRef.current, { ...input, actor: actorLabel });
      if (!res.ok) {
        notify('error', res.error ?? 'Simulated payment rejected.');
        return res;
      }
      if (res.duplicate) {
        notify('info', 'Duplicate idempotency key detected — returning prior payment without second debit.');
        return res;
      }
      commitState(res.state);
      if (firebaseUser) {
        void syncWalletOperationToFirestore({
          user: firebaseUser,
          wallet: res.state.wallet,
          ledgerEntry: res.ledgerEntry,
          payment: res.transaction,
          auditEvent: res.auditEvent,
        }).catch(() => {});
      }
      notify('success', `Payment ${res.transaction?.txnid} simulated (${res.transaction?.status}).`);
      return res;
    },
    [actorLabel, commitState, firebaseUser, notify]
  );

  const handleSimulateRefund = useCallback(
    (input: {
      transactionId: string;
      amountInr: number;
      reason: string;
      forceStatus?: 'Requested' | 'Processing' | 'Successful' | 'Failed';
    }) => {
      const res = simulateRefund(stateRef.current, { ...input, actor: actorLabel });
      if (!res.ok) {
        notify('error', res.error ?? 'Refund validation failed.');
        return res;
      }
      commitState(res.state);
      if (firebaseUser) {
        void syncWalletOperationToFirestore({
          user: firebaseUser,
          wallet: res.state.wallet,
          ledgerEntry: res.ledgerEntry,
          refund: res.refund,
          auditEvent: res.auditEvent,
        }).catch(() => {});
      }
      notify('success', `Simulated refund ${res.refund?.refundRef} (${res.refund?.status}).`);
      return res;
    },
    [actorLabel, commitState, firebaseUser, notify]
  );

  const handleRunRouting = useCallback(
    (input: { method: PaymentMethod; amountPaise: number; strategy: RoutingStrategy }) => {
      const res = computeRoutingRecommendation(stateRef.current, input);
      commitState(res.nextState);
      if (firebaseUser) {
        void syncWalletOperationToFirestore({
          user: firebaseUser,
          wallet: res.nextState.wallet,
          auditEvent: res.auditEvent,
        }).catch(() => {});
      }
      return res.recommendation;
    },
    [commitState, firebaseUser]
  );

  const handleToggleRoutingRule = useCallback(
    (ruleId: string) => {
      const next = toggleRoutingRule(stateRef.current, ruleId, actorLabel);
      commitState(next);
      notify('info', 'Updated routing rule state.');
    },
    [actorLabel, commitState, notify]
  );

  const handleAddRoutingRule = useCallback(
    (rule: Omit<RoutingRule, 'id'>) => {
      const next = addRoutingRule(stateRef.current, rule, actorLabel);
      commitState(next);
      notify('success', `Created routing rule "${rule.name}".`);
    },
    [actorLabel, commitState, notify]
  );

  const handleToggleProvider = useCallback(
    (provider: ProviderName) => {
      const cur = stateRef.current.providerToggles[provider];
      const next: QuickPayOsState = {
        ...stateRef.current,
        providerToggles: {
          ...stateRef.current.providerToggles,
          [provider]: { ...cur, enabled: !cur.enabled },
        },
      };
      commitState(next);
      notify('info', `${provider} mock adapter ${cur.enabled ? 'disabled' : 'enabled'} for routing.`);
    },
    [commitState, notify]
  );

  const handleRunReconciliation = useCallback(
    (timeWindowMinutes: number) => {
      const next = runReconciliationPass(stateRef.current, timeWindowMinutes, actorLabel);
      commitState(next);
      notify('success', `Reconciliation pass completed (±${timeWindowMinutes} min window).`);
    },
    [actorLabel, commitState, notify]
  );

  const handleReviewReconciliation = useCallback(
    (input: {
      exceptionId: string;
      reviewStatus: ReconciliationException['reviewStatus'];
      reviewerNote: string;
    }) => {
      const next = reviewReconciliationException(stateRef.current, {
        ...input,
        actor: actorLabel,
      });
      commitState(next);
      notify('success', 'Reconciliation review note saved & logged to audit trail.');
    },
    [actorLabel, commitState, notify]
  );

  const handleUpdateDispute = useCallback(
    (input: {
      disputeId: string;
      status: DisputeStatus;
      evidenceStatus: 'Pending upload' | 'Uploaded (Demo)' | 'Accepted' | 'Not required';
      notes: string;
    }) => {
      const next = updateDisputeStatus(stateRef.current, { ...input, actor: actorLabel });
      commitState(next);
      notify('success', 'Dispute status updated in demo ledger.');
    },
    [actorLabel, commitState, notify]
  );

  const handleResetWalletOnly = useCallback(() => {
    const next = resetWalletOnly(stateRef.current, actorLabel);
    commitState(next);
    notify('info', 'Demo wallet reset to ₹10,000.00 seed balance (unrelated data preserved).');
  }, [actorLabel, commitState, notify]);

  const handleResetAllDemo = useCallback(() => {
    const next = resetAllDemoData(actorLabel);
    commitState(next);
    notify('info', 'Restored complete demo workspace (2,200 transactions & ₹10,000.00 wallet).');
  }, [actorLabel, commitState, notify]);

  const handleRestoreSampleTxns = useCallback(() => {
    const next = restoreSampleTransactions(stateRef.current, actorLabel);
    commitState(next);
    notify('success', 'Restored 2,200 synthetic sample transactions.');
  }, [actorLabel, commitState, notify]);

  return (
    <QuickPayOsContext.Provider
      value={{
        ready,
        state,
        session,
        firebaseStatus,
        toast,
        dismissToast,
        notify,
        signInWithGoogle,
        signOutUser,
        handleAddTestMoney,
        handleSimulatePayment,
        handleSimulateRefund,
        handleRunRouting,
        handleToggleRoutingRule,
        handleAddRoutingRule,
        handleToggleProvider,
        handleRunReconciliation,
        handleReviewReconciliation,
        handleUpdateDispute,
        handleResetWalletOnly,
        handleResetAllDemo,
        handleRestoreSampleTxns,
      }}
    >
      {children}
    </QuickPayOsContext.Provider>
  );
};

export function useQuickPayOs(): QuickPayOsContextValue {
  const ctx = useContext(QuickPayOsContext);
  if (!ctx) {
    throw new Error('useQuickPayOs must be used inside QuickPayOsProvider.');
  }
  return ctx;
}
