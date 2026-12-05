import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  User,
  LogIn,
  LogOut,
  UserPlus,
  Bookmark,
  Download,
  Trash2,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FolderOpen
} from 'lucide-react';
import { api } from '../services/api';

function HighlightText({ text, terms }) {
  if (!text) return null;
  if (!terms || terms.length === 0) return <span>{text}</span>;

  const cleanTerms = Array.from(
    new Set(terms.map((t) => String(t).trim()).filter((t) => t.length >= 2))
  );
  if (cleanTerms.length === 0) return <span>{text}</span>;

  const escaped = cleanTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  return (
    <span>
      {parts.map((part, idx) =>
        cleanTerms.some((t) => part.toLowerCase().includes(t.toLowerCase()) || t.toLowerCase() === part.toLowerCase()) &&
        regex.test(part) ? (
          <mark key={idx} className="bg-amber-200/80 text-zinc-950 px-0.5 rounded-xs font-medium">
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </span>
  );
}

export default function SearchPortal({ onNotify, onInspectDocument }) {
  const [subTab, setSubTab] = useState('search'); // 'search' | 'saved' | 'profile'
  const [token, setToken] = useState(() => localStorage.getItem('reuters_auth_token') || '');
  const [username, setUsername] = useState(() => localStorage.getItem('reuters_auth_user') || '');
  const [authMode, setAuthMode] = useState(null); // null | 'login' | 'register'
  const [authUserInput, setAuthUserInput] = useState('');
  const [authPassInput, setAuthPassInput] = useState('');

  const [adminConfig, setAdminConfig] = useState(null);
  const [testQueries, setTestQueries] = useState([]);
  const [selectedTestQid, setSelectedTestQid] = useState('');
  const [testQueryForm, setTestQueryForm] = useState('q_desc');
  const [queryInput, setQueryInput] = useState('');

  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState(null);
  const [profileDoc, setProfileDoc] = useState(null);

  const refreshProfile = useCallback(async (activeToken) => {
    if (!activeToken) {
      setProfileDoc(null);
      return;
    }
    try {
      const me = await api.getMyProfile(activeToken);
      setProfileDoc(me);
    } catch {
      localStorage.removeItem('reuters_auth_token');
      localStorage.removeItem('reuters_auth_user');
      setToken('');
      setUsername('');
      setProfileDoc(null);
    }
  }, []);

  useEffect(() => {
    api.getSearchConfig().then((d) => setAdminConfig(d.config)).catch(() => {});
    api.getTestQueries().then((d) => setTestQueries(d.queries || [])).catch(() => {});
    if (token) refreshProfile(token);
  }, [token, refreshProfile]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialQ = params.get('q');
    const initialTestQid = params.get('test_qid');
    if (initialQ) {
      setQueryInput(initialQ);
      if (initialTestQid) setSelectedTestQid(initialTestQid);
      api.runSearch(initialQ, initialTestQid || null, token || null)
        .then((res) => setSearchResult(res))
        .catch(() => {});
    }
  }, []);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    try {
      const fn = authMode === 'register' ? api.registerUser : api.loginUser;
      const res = await fn(authUserInput, authPassInput);
      localStorage.setItem('reuters_auth_token', res.token);
      localStorage.setItem('reuters_auth_user', res.username);
      setToken(res.token);
      setUsername(res.username);
      setAuthMode(null);
      setAuthUserInput('');
      setAuthPassInput('');
      onNotify?.('success', 'Authenticated', `Signed in as ${res.username}.`);
      refreshProfile(res.token);
    } catch (err) {
      onNotify?.('error', 'Authentication Failed', err.message);
    }
  };

  const handleLogout = async () => {
    if (token) await api.logoutUser(token).catch(() => {});
    localStorage.removeItem('reuters_auth_token');
    localStorage.removeItem('reuters_auth_user');
    setToken('');
    setUsername('');
    setProfileDoc(null);
    setSubTab('search');
    onNotify?.('info', 'Signed Out', 'Switched to Guest mode.');
  };

  const handleSelectTestQuery = (qid, formOverride = testQueryForm) => {
    setSelectedTestQid(qid);
    if (!qid) return;
    const item = testQueries.find((q) => q.qid === qid);
    if (item) {
      setQueryInput(item[formOverride] || item.q_desc);
    }
  };

  const handleSearch = async (e) => {
    if (e) e.preventDefault();
    if (!queryInput.trim()) return;
    setSearching(true);
    try {
      const res = await api.runSearch(queryInput, selectedTestQid || null, token || null);
      setSearchResult(res);
      if (token) refreshProfile(token);
    } catch (err) {
      onNotify?.('error', 'Search Error', err.message || 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleToggleRelevant = async (newid, nextVal) => {
    if (!token || !searchResult?.history_id) return;
    try {
      const res = await api.markResultRelevance(searchResult.history_id, newid, nextVal, token);
      setSearchResult((prev) => ({
        ...prev,
        results: prev.results.map((r) => (r.newid === newid ? { ...r, relevant: nextVal } : r))
      }));
      setProfileDoc((prev) => (prev ? { ...prev, profile: res.profile } : prev));
      refreshProfile(token);
    } catch (err) {
      onNotify?.('error', 'Relevance Update Failed', err.message);
    }
  };

  const handleSaveCurrentSearch = async () => {
    if (!token || !searchResult?.history_id) return;
    try {
      await api.saveSearchEntry(searchResult.history_id, token);
      setSearchResult((prev) => ({ ...prev, saved: true }));
      refreshProfile(token);
      onNotify?.('success', 'Search Saved', 'Added to "Mes recherches".');
    } catch (err) {
      onNotify?.('error', 'Save Failed', err.message);
    }
  };

  const handleDownload = async (historyId, fmt) => {
    if (!token || !historyId) return;
    try {
      const fname = await api.downloadSearchHistory(historyId, fmt, token);
      refreshProfile(token);
      onNotify?.('success', 'Results Downloaded', `Exported ${fname} and recorded in history.`);
    } catch (err) {
      onNotify?.('error', 'Download Failed', err.message);
    }
  };

  const handleReopenSaved = (entry) => {
    setSearchResult({
      query_raw: entry.query_raw,
      query_terms: entry.query_terms,
      oov_terms: [],
      params: entry.params,
      total_hits: entry.total_hits ?? entry.results.length,
      response_time_ms: entry.response_time_ms ?? 0,
      p_at_k: entry.p_at_k ?? null,
      results: entry.results,
      history_id: entry.id,
      saved: entry.saved
    });
    setQueryInput(entry.query_raw);
    setSubTab('search');
  };

  const handleDeleteSaved = async (historyId) => {
    if (!token) return;
    try {
      await api.deleteSavedSearch(historyId, token);
      refreshProfile(token);
      onNotify?.('info', 'Removed', 'Removed from "Mes recherches".');
    } catch (err) {
      onNotify?.('error', 'Delete Failed', err.message);
    }
  };

  const savedEntries = (profileDoc?.history || []).filter((h) => h.saved);
  const rawHighlightWords = [
    ...(queryInput ? queryInput.split(/\s+/) : []),
    ...(searchResult?.query_terms || [])
  ];

  return (
    <div className="space-y-5">
      {/* Top User / Guest Bar */}
      <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('search')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              subTab === 'search' ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Search Engine
          </button>

          {username && (
            <>
              <button
                type="button"
                onClick={() => setSubTab('saved')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  subTab === 'saved' ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                Mes recherches ({savedEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('profile')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  subTab === 'profile' ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                Mon profil ({username})
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {username ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                <User className="w-3.5 h-3.5" />
                {username}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-xs font-semibold text-zinc-700 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500 mr-1">Mode: <strong>Guest</strong></span>
              <button
                type="button"
                onClick={() => setAuthMode(authMode === 'login' ? null : 'login')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-xs font-semibold text-zinc-800 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Login
              </button>
              <button
                type="button"
                onClick={() => setAuthMode(authMode === 'register' ? null : 'register')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Register
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Auth Form */}
      {!username && authMode && (
        <form
          onSubmit={handleAuthSubmit}
          className="bg-white rounded-2xl border border-zinc-200 p-4 sm:p-5 flex flex-col sm:flex-row items-end gap-3"
        >
          <div className="flex-1 w-full">
            <label className="block text-xs font-semibold text-zinc-700 mb-1">Username</label>
            <input
              type="text"
              required
              minLength={3}
              value={authUserInput}
              onChange={(e) => setAuthUserInput(e.target.value)}
              placeholder="e.g. etudiant42"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex-1 w-full">
            <label className="block text-xs font-semibold text-zinc-700 mb-1">Password</label>
            <input
              type="password"
              required
              minLength={4}
              value={authPassInput}
              onChange={(e) => setAuthPassInput(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-zinc-900 text-white text-xs font-semibold cursor-pointer"
          >
            {authMode === 'register' ? 'Create Account' : 'Sign In'}
          </button>
        </form>
      )}

      {/* SUBTAB 1: SEARCH */}
      {subTab === 'search' && (
        <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-5 sm:p-6 space-y-5">
          {/* Search Input & Test Query Selector */}
          <form onSubmit={handleSearch} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => {
                    setQueryInput(e.target.value);
                    if (selectedTestQid) setSelectedTestQid('');
                  }}
                  placeholder="Enter a free-text query (e.g. OPEC oil crude prices) or select a test query below..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-300 bg-zinc-50/50 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !queryInput.trim()}
                className="px-5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {searching ? 'Searching...' : 'Search'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-zinc-500 font-medium">Test Query (classes.json):</span>
                <select
                  value={selectedTestQid}
                  onChange={(e) => handleSelectTestQuery(e.target.value)}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-800"
                >
                  <option value="">-- Free Query --</option>
                  {testQueries.map((q) => (
                    <option key={q.qid} value={q.qid}>
                      {q.qid} ({testQueryForm === 'q_nom' ? q.q_nom : q.q_desc})
                    </option>
                  ))}
                </select>
                <div className="inline-flex bg-zinc-100 p-0.5 rounded-md border border-zinc-200">
                  {['q_desc', 'q_nom'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        setTestQueryForm(f);
                        if (selectedTestQid) handleSelectTestQuery(selectedTestQid, f);
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                        testQueryForm === f ? 'bg-white text-zinc-900 shadow-2xs' : 'text-zinc-500'
                      }`}
                    >
                      {f === 'q_desc' ? 'Q-desc' : 'Q-nom'}
                    </button>
                  ))}
                </div>
              </div>

              {adminConfig && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-600">
                  <span className="px-2 py-0.5 rounded bg-zinc-100 border border-zinc-200 font-mono">
                    Model: {adminConfig.model.toUpperCase()}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-zinc-100 border border-zinc-200 font-mono">
                    Matching: {adminConfig.matching}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-zinc-100 border border-zinc-200 font-mono">
                    Top-{adminConfig.top_k}
                  </span>
                </div>
              )}
            </div>
          </form>

          {/* Search Metadata & Actions */}
          {searchResult && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-50 border border-zinc-200/80 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    <strong>{searchResult.total_hits}</strong> matching docs
                  </span>
                  <span className="inline-flex items-center gap-1 text-zinc-600">
                    <Clock className="w-3.5 h-3.5" />
                    {searchResult.response_time_ms} ms
                  </span>
                  <span className="text-zinc-600">
                    Terms:{' '}
                    <code className="bg-white border border-zinc-200 px-1.5 py-0.5 rounded">
                      [{searchResult.query_terms.join(', ')}]
                    </code>
                  </span>
                  {searchResult.p_at_k !== null && searchResult.p_at_k !== undefined && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-mono font-bold">
                      P@{searchResult.results.length}: {(searchResult.p_at_k * 100).toFixed(1)}%
                    </span>
                  )}
                  {searchResult.oov_terms?.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                      <AlertTriangle className="w-3 h-3" />
                      Ignored OOV: {searchResult.oov_terms.join(', ')}
                    </span>
                  )}
                </div>

                {username && searchResult.history_id && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveCurrentSearch}
                      disabled={searchResult.saved}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-800 cursor-pointer disabled:opacity-60"
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      {searchResult.saved ? 'Saved' : 'Save Search'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(searchResult.history_id, 'csv')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-800 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(searchResult.history_id, 'json')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-800 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> JSON
                    </button>
                  </div>
                )}
              </div>

              {/* Results List */}
              {searchResult.results.length === 0 ? (
                <div className="py-10 text-center text-zinc-500 text-sm">
                  No documents matched this query.
                </div>
              ) : (
                <div className="space-y-3">
                  {searchResult.results.map((r) => {
                    const isRel = r.relevant === true;
                    return (
                      <div
                        key={r.newid}
                        style={isRel ? { backgroundColor: '#D4EDDA' } : undefined}
                        className={`rounded-xl border p-4 transition-colors ${
                          isRel ? 'border-emerald-300' : 'bg-white border-zinc-200 hover:border-zinc-300'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-zinc-900 text-white font-mono text-[11px] font-bold">
                                #{r.rank}
                              </span>
                              <span className="font-mono text-xs text-zinc-600">NEWID: {r.newid}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  onInspectDocument?.(
                                    r.newid,
                                    r.matched_terms?.[0] || '',
                                    r.score,
                                    searchResult.params?.model?.toUpperCase() || 'TF-IDF'
                                  )
                                }
                                className="text-sm font-bold text-zinc-950 hover:underline text-left cursor-pointer"
                              >
                                <HighlightText text={r.title} terms={rawHighlightWords} />
                              </button>
                            </div>

                            <p className="text-xs text-zinc-700 leading-relaxed">
                              <HighlightText text={r.snippet} terms={rawHighlightWords} />
                            </p>

                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              {(r.topics || []).map((topic) => (
                                <span
                                  key={topic}
                                  className="px-2 py-0.5 rounded-full bg-white/80 border border-zinc-300/80 text-[10px] font-semibold text-zinc-700"
                                >
                                  #{topic}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                            <span className="px-2.5 py-1 rounded-md bg-white/90 border border-zinc-200 font-mono text-xs font-bold text-zinc-900">
                              Score: {Number(r.score).toFixed(4)}
                            </span>

                            {username && searchResult.history_id && !searchResult.test_qid && (
                              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={isRel}
                                  onChange={(e) => handleToggleRelevant(r.newid, e.target.checked)}
                                  className="w-4 h-4 accent-emerald-700 rounded cursor-pointer"
                                />
                                Relevant
                              </label>
                            )}

                            {isRel && searchResult.test_qid && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-900">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Relevant (qrels)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: MES RECHERCHES */}
      {subTab === 'saved' && username && (
        <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-bold text-zinc-950">Mes recherches sauvegardées</h3>
          {savedEntries.length === 0 ? (
            <p className="text-sm text-zinc-500">No saved searches yet. Run a query and click "Save Search".</p>
          ) : (
            <div className="space-y-3">
              {savedEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="p-4 rounded-xl border border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-sm text-zinc-900">{entry.query_raw}</div>
                    <div className="text-xs text-zinc-500 mt-0.5 font-mono">
                      {entry.date} • {entry.params?.model?.toUpperCase()} / {entry.params?.matching} / Top-{entry.params?.K} • {entry.results?.length || 0} results
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReopenSaved(entry)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" /> Reopen
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(entry.id, 'csv')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSaved(entry.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 3: MON PROFIL */}
      {subTab === 'profile' && username && profileDoc && (
        <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-zinc-950 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                Mon Profil — {profileDoc.user}
              </h3>
              <p className="text-xs text-zinc-500">
                Built dynamically from query history, marked relevant documents, and saved/downloaded sessions (ready for Phase 3 personalization).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
              <h4 className="text-xs font-bold uppercase text-zinc-500 mb-2">Term Weights</h4>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(profileDoc.profile?.term_weights || {}).slice(0, 20).map(([t, w]) => (
                  <span key={t} className="px-2 py-0.5 rounded bg-white border border-zinc-200 text-xs font-mono">
                    {t}: <strong>{w}</strong>
                  </span>
                ))}
                {Object.keys(profileDoc.profile?.term_weights || {}).length === 0 && (
                  <span className="text-xs text-zinc-400">No terms recorded yet.</span>
                )}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
              <h4 className="text-xs font-bold uppercase text-zinc-500 mb-2">Class Interest</h4>
              <div className="space-y-2">
                {Object.entries(profileDoc.profile?.class_interest || {}).map(([cls, ratio]) => (
                  <div key={cls}>
                    <div className="flex justify-between text-xs mb-0.5">
                      <span className="font-semibold text-zinc-800">{cls}</span>
                      <span className="font-mono text-zinc-600">{(ratio * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 bg-zinc-200 rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-600" style={{ width: `${ratio * 100}%` }} />
                    </div>
                  </div>
                ))}
                {Object.keys(profileDoc.profile?.class_interest || {}).length === 0 && (
                  <span className="text-xs text-zinc-400">Mark relevant results to compute class interest.</span>
                )}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
              <h4 className="text-xs font-bold uppercase text-zinc-500 mb-2">
                Relevant Docs ({(profileDoc.profile?.relevant_docs || []).length})
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {(profileDoc.profile?.relevant_docs || []).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onInspectDocument?.(id, '', 1, 'Profile')}
                    className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-mono text-xs font-semibold cursor-pointer"
                  >
                    #{id}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase text-zinc-500 mb-2">
              Full Query &amp; Download History ({(profileDoc.history || []).length})
            </h4>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {(profileDoc.history || []).map((h) => (
                <div key={h.id} className="p-3 rounded-lg border border-zinc-200 text-xs flex justify-between items-center">
                  <div>
                    <strong>{h.query_raw}</strong>{' '}
                    <span className="text-zinc-500 font-mono">
                      [{h.query_terms.join(', ')}] • {h.params?.model?.toUpperCase()} / {h.params?.matching}
                    </span>
                    {h.downloads?.length > 0 && (
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-mono">
                        {h.downloads.length} export(s)
                      </span>
                    )}
                  </div>
                  <span className="text-zinc-400 font-mono">{h.date}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
