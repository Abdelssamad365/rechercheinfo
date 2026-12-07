import React, { useState } from 'react';
import { LogIn, Search, ShieldCheck, ArrowLeft, Sparkles, Lock } from 'lucide-react';
import { api } from '../services/api';

export default function LandingAuthScreen({
  onAuthSuccess,
  onContinueGuest,
  canCancel = false,
  onCancel
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await api.loginUser(username, password);
      onAuthSuccess?.(res.token, res.username, res.role || 'admin');
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen studio-canvas text-zinc-900 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-4xl">
        {/* Brand Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              Reuters-21578 Intelligent Information Retrieval
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight">
              ReutersIR Studio
            </h1>
            <p className="text-sm text-zinc-500 mt-1">
              Authentication is restricted to database-validated administrators. All other visitors enter in Guest mode.
            </p>
          </div>

          {canCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          )}
        </div>

        {/* Main 2-Column Card */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Left: Admin Sign In Form (No Self-Registration) */}
          <div className="md:col-span-7 bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-6">
            <div className="flex items-center justify-between pb-4 mb-5 border-b border-zinc-100">
              <div className="flex items-center gap-2.5">
                <div className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-zinc-900 text-white">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-zinc-950">Administrator Sign In</h2>
                  <p className="text-[11px] text-zinc-500">
                    Requires an account validated as admin in the database
                  </p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 text-[10px] font-semibold text-zinc-600 uppercase">
                Admin Only
              </span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Admin Username
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter admin username"
                  className="w-full rounded-xl border border-zinc-300 bg-zinc-50/60 px-3.5 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-xl border border-zinc-300 bg-zinc-50/60 px-3.5 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:bg-white"
                />
              </div>

              {errorMsg && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-4 h-4" />
                {loading ? 'Verifying Admin Status...' : 'Sign In as Administrator'}
              </button>

              <div className="space-y-1.5 pt-1 text-[11px] text-zinc-500">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Passwords are protected using salted PBKDF2-HMAC-SHA256 hashing.</span>
                </div>
                <p className="text-zinc-400">
                  Public account creation is disabled. Non-validated users do not receive account access and browse as Guest.
                </p>
              </div>
            </form>
          </div>

          {/* Right: Guest Access */}
          <div className="md:col-span-5 flex flex-col gap-4">
            <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-5 flex-1 flex flex-col justify-between">
              <div>
                <div className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 mb-3">
                  <Search className="w-4 h-4" />
                </div>
                <h2 className="text-base font-bold text-zinc-950">Enter as Guest</h2>
                <p className="text-xs text-zinc-500 mt-1.5 leading-relaxed">
                  Search the Reuters-21578 collection and inspect the Top-K ranked results immediately without an account.
                </p>
                <ul className="mt-3 space-y-1.5 text-[11px] text-zinc-600">
                  <li>• Free-text &amp; benchmark query search</li>
                  <li>• Top-K ranked results with highlighted terms</li>
                  <li>• Relevance marking, saved searches, downloads &amp; Admin Studio require Admin sign-in</li>
                </ul>
              </div>
              <button
                type="button"
                onClick={onContinueGuest}
                className="mt-5 w-full py-2.5 px-4 rounded-xl border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-900 text-xs font-bold cursor-pointer transition-colors"
              >
                Continue as Guest &rarr;
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
