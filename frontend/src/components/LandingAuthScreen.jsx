import React, { useState } from 'react';
import { LogIn, UserPlus, Search, Settings, ShieldCheck, ArrowLeft, Sparkles } from 'lucide-react';
import { api } from '../services/api';

export default function LandingAuthScreen({
  onAuthSuccess,
  onContinueGuest,
  onOpenAdmin,
  canCancel = false,
  onCancel
}) {
  const [tab, setTab] = useState('login'); // 'login' | 'register'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const fn = tab === 'register' ? api.registerUser : api.loginUser;
      const res = await fn(username, password);
      onAuthSuccess?.(res.token, res.username);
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
              Sign in to access saved searches, relevance feedback &amp; your user profile, or continue as a Guest.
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
          {/* Left: Login / Register Form */}
          <div className="md:col-span-7 bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-6">
            <div className="inline-flex bg-zinc-100 p-1 rounded-xl border border-zinc-200 w-full mb-5">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setErrorMsg('');
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'login' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setErrorMsg('');
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'register' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                Create Account
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Username
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. etudiant42"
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
                  placeholder="Minimum 4 characters"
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
                className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {loading
                  ? 'Authenticating...'
                  : tab === 'register'
                  ? 'Create Account & Enter Search Portal'
                  : 'Sign In to Search Portal'}
              </button>

              <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 pt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Passwords are protected using salted PBKDF2-HMAC-SHA256 hashing.</span>
              </div>
            </form>
          </div>

          {/* Right: Guest & Admin Access */}
          <div className="md:col-span-5 flex flex-col gap-4">
            <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-5 flex-1 flex flex-col justify-between">
              <div>
                <div className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 mb-3">
                  <Search className="w-4 h-4" />
                </div>
                <h2 className="text-base font-bold text-zinc-950">Access as Guest</h2>
                <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                  Search the Reuters-21578 collection and inspect the Top-K ranked results immediately without an account. You can sign in anytime from the top-right corner.
                </p>
              </div>
              <button
                type="button"
                onClick={onContinueGuest}
                className="mt-4 w-full py-2.5 px-4 rounded-xl border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-900 text-xs font-bold cursor-pointer transition-colors"
              >
                Continue as Guest &rarr;
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-5 flex flex-col justify-between">
              <div>
                <div className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-zinc-100 border border-zinc-200 text-zinc-800 mb-3">
                  <Settings className="w-4 h-4" />
                </div>
                <h2 className="text-base font-bold text-zinc-950">Administrator Studio</h2>
                <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                  Manage corpus ingestion, NLP pipeline, index checkpoints, search parameters, and model evaluation benchmarks.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="mt-4 w-full py-2.5 px-4 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-900 text-xs font-bold cursor-pointer transition-colors"
              >
                Open Admin Studio &rarr;
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
