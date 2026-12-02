import React, { useState } from 'react';
import { ApiError, apiClient } from '../../lib/api.ts';
import { FeedbackBanner } from '../../components/ui/Primitives.tsx';

export function ContactPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [fullName, setFullName] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [topic, setTopic] = useState('Platform Architecture');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.post<{ id: string }>('/api/public/contact', {
        fullName,
        workEmail,
        companyName,
        topic,
        message,
      });
      setSuccessId(res.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-5 space-y-5">
          <p className="text-xs font-medium text-[#5E6760]">Contact QUICKPAY</p>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-[#171B18]">
            Speak with our architecture and onboarding team
          </h1>
          <p className="text-base text-[#3A423C] leading-relaxed">
            Questions about sandbox evaluation, provider adapter design, security architecture, or
            commercial onboarding? Send us a direct inquiry.
          </p>
          <div className="border-t border-[#E4E1D6] pt-6 space-y-3 text-sm text-[#3A423C]">
            <p>
              <strong className="text-[#171B18]">Platform Mode:</strong> Merchant Sandbox & Demo
              Evaluation
            </p>
            <p>
              <strong className="text-[#171B18]">Console Access:</strong>{' '}
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="underline underline-offset-4 text-[#0F2A1E] font-medium"
              >
                Sign in to Merchant / Admin Workspace
              </button>
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 border border-[#E4E1D6] bg-[#FCFCF9] p-8">
          {successId ? (
            <div className="space-y-4">
              <FeedbackBanner
                type="success"
                message={`Inquiry recorded (Reference: ${successId}).`}
              />
              <p className="text-sm text-[#3A423C]">
                Thank you for reaching out. Your inquiry has been logged in the QUICKPAY platform
                administration queue.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSuccessId(null);
                  setFullName('');
                  setWorkEmail('');
                  setCompanyName('');
                  setMessage('');
                }}
                className="px-5 py-2.5 text-sm font-medium border border-[#E4E1D6]"
              >
                Send Another Inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="ct-name" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Full Name *
                  </label>
                  <input
                    id="ct-name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                  />
                </div>
                <div>
                  <label htmlFor="ct-email" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Work Email *
                  </label>
                  <input
                    id="ct-email"
                    type="email"
                    required
                    value={workEmail}
                    onChange={(e) => setWorkEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="ct-company" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Company *
                  </label>
                  <input
                    id="ct-company"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                  />
                </div>
                <div>
                  <label htmlFor="ct-topic" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                    Topic
                  </label>
                  <select
                    id="ct-topic"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                  >
                    <option value="Platform Architecture">Platform Architecture</option>
                    <option value="Sandbox Evaluation">Sandbox Evaluation</option>
                    <option value="Provider Partnership">Provider Partnership</option>
                    <option value="Security & Compliance">Security & Compliance</option>
                    <option value="General Inquiry">General Inquiry</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ct-msg" className="block text-xs font-medium text-[#3A423C] mb-1.5">
                  Message *
                </label>
                <textarea
                  id="ct-msg"
                  required
                  minLength={10}
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E4E1D6] bg-[#F9F8F4]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-3 text-sm font-semibold bg-[#0F2A1E] text-[#F9F8F4] hover:bg-[#163A2A] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Sending...' : 'Send Inquiry'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
