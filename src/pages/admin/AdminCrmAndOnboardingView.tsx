import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Search, Upload } from 'lucide-react';
import { ApiError, apiClient, downloadWithAuth } from '../../lib/api.ts';
import { formatDateTime, formatMinorCurrency, formatShortDate } from '../../lib/format.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  MERCHANT_CRM_STAGES,
  type DocumentRecord,
  type LeadActivityRecord,
  type MerchantCrmStage,
  type MerchantLeadRecord,
  type MerchantOnboardingAppRecord,
} from '../../shared/types.ts';
import {
  ErrorState,
  FeedbackBanner,
  LoadingState,
  ModalPanel,
  StatusText,
} from '../../components/ui/Primitives.tsx';

const SAMPLE_PROSPECT_CSV = `legal_entity_name,brand_name,website,industry,state,gstin,contact_person,email,mobile,expected_monthly_gmv_inr,current_gateway
Aarav Organics Pvt Ltd,Aarav Organics,https://aaravorganics.example,D2C Wellness,Karnataka,29AABCA1234D1Z9,Neha Kapoor,neha@aaravorganics.example,+91-98450-11223,18500000,Razorpay
Deccan Mobility Solutions LLP,Deccan Rides,https://deccanrides.example,Mobility & Transit,Telangana,36AABCD8877K1Z1,Karthik Reddy,karthik@deccanrides.example,+91-98490-44556,42000000,PayU`;

export function AdminCrmView() {
  const { token, hasPermission } = useAuth();
  const canWriteCrm = hasPermission('crm:write');

  const [leads, setLeads] = useState<MerchantLeadRecord[]>([]);
  const [targets, setTargets] = useState<
    Array<{
      id: string;
      ownerName: string;
      periodLabel: string;
      targetMerchants: number;
      targetGmvMinor: number;
      achievedMerchants: number;
      achievedGmvMinor: number;
    }>
  >([]);
  const [stageFilter, setStageFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modals / Drawers
  const [showNew, setShowNew] = useState(false);
  const [showCsv, setShowCsv] = useState(false);
  const [selectedLead, setSelectedLead] = useState<MerchantLeadRecord | null>(null);
  const [activities, setActivities] = useState<LeadActivityRecord[]>([]);

  // New lead form
  const [legalEntityName, setLegalEntityName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [industry, setIndustry] = useState('D2C & E-Commerce');
  const [gstin, setGstin] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [expectedGmvInr, setExpectedGmvInr] = useState('15000000');
  const [currentGateway, setCurrentGateway] = useState('Razorpay');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'strategic'>('high');

  // Activity form
  const [actType, setActType] = useState<'call' | 'meeting' | 'email' | 'proposal' | 'note'>('call');
  const [actSummary, setActSummary] = useState('');

  // Bulk CSV state
  const [csvText, setCsvText] = useState('');
  const [csvResult, setCsvResult] = useState<{
    totalRows: number;
    importedCount: number;
    skippedDuplicates: Array<{ row: number; email: string; reason: string }>;
    invalidRows: Array<{ row: number; reason: string }>;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (stageFilter !== 'all') qs.set('stage', stageFilter);
      if (search.trim()) qs.set('search', search.trim());
      const [ld, tg] = await Promise.all([
        apiClient.get<{ leads: MerchantLeadRecord[] }>(`/api/admin/crm/leads?${qs.toString()}`, token),
        apiClient.get<{ targets: typeof targets }>('/api/admin/crm/targets', token),
      ]);
      setLeads(ld.leads);
      setTargets(tg.targets);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load Merchant CRM.');
    } finally {
      setLoading(false);
    }
  }, [token, stageFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  const openLeadDetail = async (lead: MerchantLeadRecord) => {
    setSelectedLead(lead);
    try {
      const res = await apiClient.get<{ activities: LeadActivityRecord[] }>(
        `/api/admin/crm/leads/${lead.id}/activities`,
        token
      );
      setActivities(res.activities);
    } catch {
      setActivities([]);
    }
  };

  const createLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiClient.post(
        '/api/admin/crm/leads',
        {
          legalEntityName,
          brandName,
          industry,
          gstin,
          contactPerson,
          email,
          mobile,
          expectedMonthlyGmvMinor: Math.round(Number(expectedGmvInr || 0) * 100),
          currentGateway,
          priority,
          stage: 'Lead created',
        },
        token
      );
      setShowNew(false);
      setLegalEntityName('');
      setBrandName('');
      setGstin('');
      setContactPerson('');
      setEmail('');
      setMobile('');
      setFeedback('Created new merchant lead in CRM pipeline.');
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create lead.');
    }
  };

  const updateStage = async (leadId: string, stage: MerchantCrmStage) => {
    try {
      const res = await apiClient.patch<{ lead: MerchantLeadRecord }>(
        `/api/admin/crm/leads/${leadId}`,
        { stage },
        token
      );
      setLeads((prev) => prev.map((l) => (l.id === leadId ? res.lead : l)));
      if (selectedLead?.id === leadId) {
        setSelectedLead(res.lead);
        openLeadDetail(res.lead);
      }
      setFeedback(`Updated CRM stage to "${stage}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update lead stage.');
    }
  };

  const addActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead) return;
    try {
      await apiClient.post(
        `/api/admin/crm/leads/${selectedLead.id}/activities`,
        { activityType: actType, summary: actSummary },
        token
      );
      setActSummary('');
      openLeadDetail(selectedLead);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not log activity.');
    }
  };

  const importCsv = async () => {
    setError(null);
    try {
      const res = await apiClient.post<NonNullable<typeof csvResult>>(
        '/api/admin/crm/leads/import-csv',
        { csvText },
        token
      );
      setCsvResult(res);
      setFeedback(`Imported ${res.importedCount} leads (${res.skippedDuplicates.length} duplicates skipped).`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'CSV import failed.');
    }
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  };

  if (loading && leads.length === 0) return <LoadingState label="Loading Merchant Acquisition CRM..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#171B18]">
            Merchant Acquisition CRM
          </h1>
          <p className="text-xs text-[#5E6760] mt-1">
            19-stage merchant lifecycle · Bulk prospect CSV import with email/GSTIN duplicate guard
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWriteCrm && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCsvResult(null);
                  setShowCsv(true);
                }}
                className="px-3.5 py-2 text-xs font-medium border border-[#E4E1D6] bg-[#FCFCF9] hover:border-[#0F2A1E] inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Prospect CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setShowNew(true)}
                className="px-3.5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Lead</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => token && downloadWithAuth('/api/admin/crm/leads/export', 'quickpay-crm-leads.csv', token)}
            className="px-3.5 py-2 text-xs border border-[#E4E1D6] bg-[#FCFCF9] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      {/* Sales Targets */}
      {targets.length > 0 && (
        <div className="border border-[#E4E1D6] bg-[#FCFCF9] p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
          {targets.map((t) => (
            <React.Fragment key={t.id}>
              <div>
                <p className="text-xs text-[#5E6760]">{t.periodLabel}</p>
                <p className="text-sm font-semibold text-[#171B18]">{t.ownerName}</p>
              </div>
              <div>
                <p className="text-xs text-[#5E6760]">Merchant Conversion Target</p>
                <p className="font-mono text-sm font-semibold tabular-nums">
                  {t.achievedMerchants} / {t.targetMerchants} merchants
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5E6760]">Pipeline GMV Planning Target</p>
                <p className="font-mono text-sm font-semibold tabular-nums">
                  {formatMinorCurrency(t.achievedGmvMinor)} / {formatMinorCurrency(t.targetGmvMinor)}
                </p>
              </div>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Search & Stage Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-[#5E6760] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search brand, legal name, email, or GSTIN..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-[#E4E1D6] bg-[#FCFCF9]"
          />
        </div>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          aria-label="Filter CRM pipeline stage"
          className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#FCFCF9]"
        >
          <option value="all">All 19 Pipeline Stages ({leads.length})</option>
          {MERCHANT_CRM_STAGES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {/* Leads Table */}
      <div className="border border-[#E4E1D6] bg-[#FCFCF9] overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#E4E1D6] text-xs text-[#5E6760]">
              <th className="py-3 px-4 font-medium">Brand & Legal Entity</th>
              <th className="py-3 px-4 font-medium">Contact</th>
              <th className="py-3 px-4 font-medium text-right">Est. Monthly GMV</th>
              <th className="py-3 px-4 font-medium">Stage (19-Step)</th>
              <th className="py-3 px-4 font-medium">Priority</th>
              <th className="py-3 px-4 font-medium text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1EFE8]">
            {leads.map((l) => (
              <tr key={l.id} className="hover:bg-[#F9F8F4]">
                <td className="py-3 px-4">
                  <p className="text-xs font-semibold text-[#171B18]">{l.brandName}</p>
                  <p className="text-[11px] text-[#5E6760]">
                    {l.legalEntityName} · {l.industry}
                  </p>
                </td>
                <td className="py-3 px-4 text-xs">
                  <p>{l.contactPerson}</p>
                  <p className="font-mono text-[11px] text-[#5E6760]">{l.email}</p>
                </td>
                <td className="py-3 px-4 font-mono text-xs text-right tabular-nums">
                  {formatMinorCurrency(l.expectedMonthlyGmvMinor)}
                </td>
                <td className="py-3 px-4">
                  {canWriteCrm ? (
                    <select
                      value={l.stage}
                      aria-label={`Stage for ${l.brandName}`}
                      onChange={(e) => updateStage(l.id, e.target.value as MerchantCrmStage)}
                      className="px-2 py-1 text-xs border border-[#E4E1D6] bg-[#F9F8F4] max-w-[190px]"
                    >
                      {MERCHANT_CRM_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs font-mono">{l.stage}</span>
                  )}
                </td>
                <td className="py-3 px-4">
                  <StatusText status={l.priority} />
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => openLeadDetail(l)}
                    className="text-xs font-medium text-[#0F2A1E] underline underline-offset-4"
                  >
                    Activities
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Selected Lead Activities Drawer */}
      {selectedLead && (
        <div className="border border-[#0F2A1E] bg-[#FCFCF9] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#171B18]">
                {selectedLead.brandName} · Activity & Follow-up Log
              </h2>
              <p className="text-xs text-[#5E6760] mt-0.5">
                Owner: {selectedLead.assignedSalesManager} · GSTIN: {selectedLead.gstin || 'Pending'} ·{' '}
                Current Gateway: {selectedLead.currentGateway || 'Not specified'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedLead(null)}
              className="px-3 py-1 text-xs border border-[#E4E1D6]"
            >
              Close
            </button>
          </div>

          {canWriteCrm && (
            <form onSubmit={addActivity} className="flex flex-wrap gap-3">
              <select
                value={actType}
                onChange={(e) => setActType(e.target.value as typeof actType)}
                className="px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="call">Call</option>
                <option value="meeting">Meeting</option>
                <option value="email">Email</option>
                <option value="proposal">Proposal</option>
                <option value="note">Note</option>
              </select>
              <input
                required
                minLength={3}
                value={actSummary}
                onChange={(e) => setActSummary(e.target.value)}
                placeholder="Log sales interaction summary or next follow-up action..."
                className="flex-1 min-w-[240px] px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
              >
                Log Activity
              </button>
            </form>
          )}

          <div className="divide-y divide-[#F1EFE8] border border-[#E4E1D6]">
            {activities.map((a) => (
              <div key={a.id} className="p-3.5 text-xs flex items-start justify-between gap-4">
                <div>
                  <span className="font-mono uppercase text-[11px] text-[#0F2A1E] mr-2">
                    [{a.activityType}]
                  </span>
                  <span className="text-[#171B18]">{a.summary}</span>
                </div>
                <span className="font-mono text-[11px] text-[#5E6760] shrink-0">
                  {a.actorEmail} · {formatDateTime(a.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New Lead Modal */}
      <ModalPanel open={showNew} onClose={() => setShowNew(false)} title="Create Merchant Lead">
        <form onSubmit={createLead} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Legal Entity Name *</label>
              <input
                required
                value={legalEntityName}
                onChange={(e) => setLegalEntityName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Brand Name *</label>
              <input
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Contact Person *</label>
              <input
                required
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Work Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">GSTIN</label>
              <input
                value={gstin}
                onChange={(e) => setGstin(e.target.value)}
                placeholder="27AAB..."
                className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Est. Monthly GMV (INR)</label>
              <input
                type="number"
                value={expectedGmvInr}
                onChange={(e) => setExpectedGmvInr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as typeof priority)}
                className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="strategic">Strategic</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="px-4 py-2 text-xs border border-[#E4E1D6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
            >
              Save Merchant Lead
            </button>
          </div>
        </form>
      </ModalPanel>

      {/* Bulk CSV Import Modal */}
      <ModalPanel
        open={showCsv}
        onClose={() => setShowCsv(false)}
        title="Bulk Prospect CSV Import (Founder Database Ingestion)"
        subtitle="Automatically validates columns and skips duplicate emails or GSTINs."
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFile}
              className="text-xs"
            />
            <button
              type="button"
              onClick={() => setCsvText(SAMPLE_PROSPECT_CSV)}
              className="px-3 py-1.5 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
            >
              Load Sample Prospect CSV
            </button>
          </div>

          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="legal_entity_name,brand_name,website,industry,state,gstin,contact_person,email,mobile,expected_monthly_gmv_inr,current_gateway"
            className="w-full p-3 text-xs font-mono border border-[#E4E1D6] bg-[#F9F8F4]"
          />

          {csvResult && (
            <div className="border border-[#E4E1D6] bg-[#F9F8F4] p-3 text-xs space-y-1">
              <p className="font-semibold text-[#0F2A1E]">
                Processed {csvResult.totalRows} rows: {csvResult.importedCount} imported ·{' '}
                {csvResult.skippedDuplicates.length} duplicates skipped ·{' '}
                {csvResult.invalidRows.length} invalid
              </p>
              {csvResult.skippedDuplicates.map((d) => (
                <p key={`${d.row}-${d.email}`} className="text-[#854D0E]">
                  Row {d.row}: {d.email} — {d.reason}
                </p>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCsv(false)}
              className="px-4 py-2 text-xs border border-[#E4E1D6]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!csvText.trim()}
              onClick={importCsv}
              className="px-5 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4] disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Run CSV Import</span>
            </button>
          </div>
        </div>
      </ModalPanel>
    </div>
  );
}

export function AdminOnboardingKycView() {
  const { user, token, hasPermission } = useAuth();
  const canReviewKyc = hasPermission('kyc:review');
  const canApproveKyc = hasPermission('kyc:approve');

  const [apps, setApps] = useState<Array<MerchantOnboardingAppRecord & { merchantStatus?: string }>>([]);
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [selected, setSelected] = useState<MerchantOnboardingAppRecord | null>(null);
  const [remarks, setRemarks] = useState('');
  const [riskClass, setRiskClass] = useState<'low' | 'medium' | 'high'>('low');
  const [bankVerStatus, setBankVerStatus] = useState<'pending' | 'verified' | 'rejected'>('verified');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [onb, dc] = await Promise.all([
        apiClient.get<{ applications: typeof apps }>('/api/admin/onboarding', token),
        apiClient.get<{ documents: DocumentRecord[] }>('/api/admin/documents?scope=merchant_kyc', token),
      ]);
      setApps(onb.applications);
      setDocs(dc.documents);
      if (onb.applications.length > 0 && !selected) {
        const first = onb.applications[0];
        setSelected(first);
        setRiskClass(first.riskClassification);
        setBankVerStatus(first.bankVerificationStatus);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load KYC applications.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const submitKycDecision = async (decision: 'in_review' | 'changes_requested' | 'approved' | 'rejected') => {
    if (!selected) return;
    setError(null);
    try {
      const res = await apiClient.patch<{ application: MerchantOnboardingAppRecord }>(
        `/api/admin/onboarding/${selected.merchantId}/review`,
        {
          decision,
          riskClassification: riskClass,
          bankVerificationStatus: bankVerStatus,
          remarks: remarks.trim() || `KYC decision updated to ${decision}.`,
        },
        token
      );
      setSelected(res.application);
      setRemarks('');
      setFeedback(`Updated KYC status for ${selected.brandName} to ${decision}.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'KYC decision update failed.');
    }
  };

  const reviewDoc = async (doc: DocumentRecord, status: 'accepted' | 'reupload_required' | 'rejected') => {
    try {
      await apiClient.patch(
        `/api/admin/documents/${doc.id}/review`,
        {
          status,
          reviewRemarks: status === 'accepted' ? 'Verified in KYC inspection.' : '',
          rejectionReason: status === 'accepted' ? '' : 'Please upload a clearer signed copy.',
        },
        token
      );
      setFeedback(`Document "${doc.docType}" marked ${status.replace('_', ' ')}.`);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Document review failed.');
    }
  };

  if (loading) return <LoadingState label="Loading Onboarding & KYC Review queue..." />;

  const selectedDocs = selected
    ? docs.filter((d) => d.ownerType === 'merchant' && d.ownerId === selected.merchantId)
    : [];

  const selfSubmitted = Boolean(selected?.submittedByUserId && user?.id === selected.submittedByUserId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#171B18]">
          Merchant 7-Step Onboarding & KYC Review
        </h1>
        <p className="text-xs text-[#5E6760] mt-1">
          Maker-checker enforcement blocks self-approval · PAN & bank accounts stored encrypted and masked
        </p>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <FeedbackBanner type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Queue List */}
        <div className="lg:col-span-4 border border-[#E4E1D6] bg-[#FCFCF9] divide-y divide-[#F1EFE8]">
          {apps.map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => {
                setSelected(app);
                setRiskClass(app.riskClassification);
                setBankVerStatus(app.bankVerificationStatus);
              }}
              className={`w-full text-left p-4 transition-colors ${
                selected?.id === app.id ? 'bg-[#F1EFE8]' : 'hover:bg-[#F9F8F4]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#171B18]">{app.brandName || app.merchantName}</p>
                <StatusText status={app.status} />
              </div>
              <p className="text-xs text-[#5E6760] mt-1">
                Step {app.currentStep}/7 · Risk: {app.riskClassification} · Bank: {app.bankVerificationStatus}
              </p>
            </button>
          ))}
        </div>

        {/* Selected Dossier */}
        {selected && (
          <div className="lg:col-span-8 border border-[#E4E1D6] bg-[#FCFCF9] p-6 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4E1D6] pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#171B18]">
                  {selected.legalEntityName}
                </h2>
                <p className="text-xs text-[#5E6760] mt-1">
                  {selected.constitution} · GSTIN: <span className="font-mono">{selected.gstin || 'Unregistered'}</span> ·
                  PAN: <span className="font-mono">{selected.panMasked || '—'}</span>
                </p>
              </div>
              <StatusText status={selected.status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="border border-[#E4E1D6] bg-[#F9F8F4] p-4 space-y-1">
                <p className="font-semibold text-[#171B18]">Authorised Signatory</p>
                <p>{selected.repName} ({selected.repDesignation})</p>
                <p className="font-mono text-[#5E6760]">{selected.repEmail} · {selected.repPhone}</p>
              </div>
              <div className="border border-[#E4E1D6] bg-[#F9F8F4] p-4 space-y-1">
                <p className="font-semibold text-[#171B18]">Bank Settlement Account (Masked)</p>
                <p>{selected.bankName} · {selected.bankAccountType}</p>
                <p className="font-mono text-[#5E6760]">
                  Acct: {selected.bankAccountMasked || 'Pending'} · IFSC: {selected.bankIfsc || 'Pending'}
                </p>
              </div>
            </div>

            {/* Merchant KYC Documents */}
            <div className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-[#171B18]">
                Uploaded KYC Documents ({selectedDocs.length})
              </h3>
              <div className="border border-[#E4E1D6] divide-y divide-[#F1EFE8]">
                {selectedDocs.length === 0 ? (
                  <p className="p-4 text-xs text-[#5E6760]">No KYC documents uploaded yet.</p>
                ) : (
                  selectedDocs.map((d) => (
                    <div key={d.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-medium text-[#171B18]">
                          {d.docType} <span className="font-mono text-[#5E6760]">v{d.versionNumber}</span>
                        </p>
                        <p className="text-[11px] text-[#5E6760]">
                          {d.fileName} · Scan: {d.malwareScanStatus} · Uploaded {formatShortDate(d.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusText status={d.status} />
                        <button
                          type="button"
                          onClick={() => token && downloadWithAuth(`/api/documents/${d.id}/download`, d.fileName, token)}
                          className="px-2 py-1 border border-[#E4E1D6]"
                        >
                          Download
                        </button>
                        {canReviewKyc && (
                          <>
                            <button
                              type="button"
                              onClick={() => reviewDoc(d, 'accepted')}
                              className="px-2 py-1 bg-[#0F2A1E] text-[#F9F8F4]"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => reviewDoc(d, 'reupload_required')}
                              className="px-2 py-1 border border-[#854D0E] text-[#854D0E]"
                            >
                              Re-upload
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* KYC Reviewer Decision Panel */}
            {canReviewKyc && (
              <div className="border-t border-[#E4E1D6] pt-5 space-y-4">
                <h3 className="font-display text-sm font-semibold text-[#171B18]">
                  KYC Review & Final Sign-off
                </h3>
                {selfSubmitted && (
                  <FeedbackBanner
                    type="info"
                    message="Separation of duties: You submitted this dossier, so self-approval is restricted on the server."
                  />
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Risk Classification</label>
                    <select
                      value={riskClass}
                      onChange={(e) => setRiskClass(e.target.value as typeof riskClass)}
                      className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
                    >
                      <option value="low">Low Risk</option>
                      <option value="medium">Medium Risk</option>
                      <option value="high">High Risk (Enhanced Due Diligence)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Bank Verification</label>
                    <select
                      value={bankVerStatus}
                      onChange={(e) => setBankVerStatus(e.target.value as typeof bankVerStatus)}
                      className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
                    >
                      <option value="pending">Pending Verification</option>
                      <option value="verified">Bank Account Verified</option>
                      <option value="rejected">Bank Details Rejected</option>
                    </select>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Enter KYC audit remarks (required for rejection or changes requested)..."
                  className="w-full px-3 py-2 text-xs border border-[#E4E1D6] bg-[#F9F8F4]"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => submitKycDecision('in_review')}
                    className="px-3.5 py-2 text-xs border border-[#E4E1D6]"
                  >
                    Mark In Review
                  </button>
                  <button
                    type="button"
                    onClick={() => submitKycDecision('changes_requested')}
                    className="px-3.5 py-2 text-xs border border-[#854D0E] text-[#854D0E]"
                  >
                    Request Changes
                  </button>
                  {canApproveKyc && (
                    <>
                      <button
                        type="button"
                        onClick={() => submitKycDecision('approved')}
                        className="px-4 py-2 text-xs font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
                      >
                        Approve Onboarding
                      </button>
                      <button
                        type="button"
                        onClick={() => submitKycDecision('rejected')}
                        className="px-4 py-2 text-xs font-semibold bg-[#991B1B] text-white"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
