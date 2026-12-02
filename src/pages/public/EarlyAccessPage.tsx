import React, { useState } from 'react';
import { ApiError, apiClient } from '../../lib/api.ts';
import { FeedbackBanner } from '../../components/ui/Primitives.tsx';

export function EarlyAccessPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [businessSegment, setBusinessSegment] = useState('D2C & E-Commerce');
  const [monthlyVolumeBand, setMonthlyVolumeBand] = useState('Under INR 50L / mo (Sandbox)');
  const [currentProviders, setCurrentProviders] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.post<{ id: string; message: string }>(
        '/api/public/early-access',
        {
          companyName,
          contactName,
          workEmail,
          businessSegment,
          monthlyVolumeBand,
          currentProviders,
          notes,
        }
      );
      setSubmittedId(res.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-5 space-y-6">
          <p className="text-xs font-medium text-[#5E6760]">Early Access Program</p>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[#171B18]">
            Request early access to QUICKPAY
          </h1>
          <p className="text-base text-[#3A423C] leading-relaxed">
            Share your business profile and payment orchestration requirements. All requests are
            stored in our platform onboarding queue for review.
          </p>

          <div className="border-t border-[#E4E1D6] pt-6 space-y-4 text-sm text-[#3A423C]">
            <div>
              <p className="font-display font-semibold text-[#171B18]">Want immediate hands-on access?</p>
              <p className="mt-1 text-xs text-[#5E6760]">
                You can self-provision an isolated sandbox workspace right now without waiting.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="mt-3 px-4 py-2 text-xs font-semibold border border-[#0F2A1E] text-[#0F2A1E] hover:bg-[#0F2A1E] hover:text-[#F9F8F4] transition-colors"
              >
                Open Sandbox Sign-Up
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 border border-[#E4E1D6] bg-[#FCFCF9] p-8">
          {submittedId ? (
            <div className="space-y-4">
              <FeedbackBanner
                type="success"
                message={`Early access request recorded (Reference: ${submittedId}).`}
              />
              <p className="text-sm text-[#3A423C]">
                Thank you, {contactName}. Your request for <strong>{companyName}</strong> has been
                persisted for onboarding review.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="px-5 py-2.5 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4]"
                >
                  Explore Sandbox Console
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedId(null);
                    setCompanyName('');
                    setContactName('');
                    setWorkEmail('');
                    setNotes('');
                  }}
                  className="px-5 py-2.5 text-sm font-medium border border-[#E4E1D6]"
                >
                  Submit Another Request
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="ea-company" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Company Name *
                  </label>
                  <input
                    id="ea-company"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Verve Consumer Brands"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4] text-[#171B18]"
                  />
                </div>
                <div>
                  <label htmlFor="ea-contact" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Full Name *
                  </label>
                  <input
                    id="ea-contact"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="e.g. Ananya Sharma"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4] text-[#171B18]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="ea-email" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Work Email *
                  </label>
                  <input
                    id="ea-email"
                    type="email"
                    required
                    value={workEmail}
                    onChange={(e) => setWorkEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4] text-[#171B18]"
                  />
                </div>
                <div>
                  <label htmlFor="ea-segment" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Business Segment *
                  </label>
                  <select
                    id="ea-segment"
                    value={businessSegment}
                    onChange={(e) => setBusinessSegment(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4] text-[#171B18]"
                  >
                    <option value="D2C & E-Commerce">D2C & E-Commerce</option>
                    <option value="Startup / Digital-First">Startup / Digital-First</option>
                    <option value="NBFC & Financial Services">NBFC & Financial Services</option>
                    <option value="Enterprise Merchant">Enterprise Merchant</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="ea-volume" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Estimated Monthly Volume
                  </label>
                  <select
                    id="ea-volume"
                    value={monthlyVolumeBand}
                    onChange={(e) => setMonthlyVolumeBand(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4] text-[#171B18]"
                  >
                    <option value="Under INR 50L / mo (Sandbox)">Under INR 50L / mo (Sandbox)</option>
                    <option value="INR 50L - 5Cr / mo">INR 50L - 5Cr / mo</option>
                    <option value="INR 5Cr - 25Cr / mo">INR 5Cr - 25Cr / mo</option>
                    <option value="INR 25Cr+ / mo">INR 25Cr+ / mo</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ea-providers" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Current / Target Providers
                  </label>
                  <input
                    id="ea-providers"
                    value={currentProviders}
                    onChange={(e) => setCurrentProviders(e.target.value)}
                    placeholder="e.g. Razorpay, PayU, Cashfree"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4] text-[#171B18]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ea-notes" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                  Orchestration Goals & Notes
                </label>
                <textarea
                  id="ea-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share payment methods, routing priorities, or reconciliation needs..."
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4] text-[#171B18]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-6 py-3 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Submitting Request...' : 'Submit Early Access Request'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
