import React, { useState, useEffect } from 'react';
import { Sliders, Save, Database, FileJson, CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../services/api';

const MODEL_LABELS = {
  tfidf: 'TF-IDF (tf × idf)',
  tf: 'TF (Normalized Term Frequency)',
  f: 'F (Raw Frequency)',
  bow: 'BoW (Binary 0/1)'
};

const MATCHING_LABELS = {
  cosine: 'Cosine Similarity',
  dot: 'Dot Product (Produit scalaire)',
  dice: 'Dice Coefficient',
  jaccard: 'Jaccard Coefficient',
  euclidean: 'Euclidean Distance (ascending)',
  boolean_and: 'Boolean AND (on BoW)',
  boolean_or: 'Boolean OR (on BoW)'
};

export default function AdminSearchConfigSection({ onNotify, onDatasetLoaded }) {
  const [config, setConfig] = useState({
    index_name: 'reuters_part2_index',
    model: 'tfidf',
    matching: 'cosine',
    max_query_terms: 15,
    overflow_behavior: 'truncate',
    top_k: 10
  });
  const [savedIndexes, setSavedIndexes] = useState([]);
  const [classesCount, setClassesCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [loadingCorpus, setLoadingCorpus] = useState(false);

  const loadConfig = async () => {
    try {
      const data = await api.getSearchConfig();
      if (data.config) setConfig(data.config);
      setSavedIndexes(data.available_indexes || []);
      setClassesCount(data.classes_count || 0);
    } catch (err) {
      console.warn('Could not load search config:', err);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateSearchConfig(config);
      setConfig(res.config);
      onNotify?.(
        'success',
        'Search Settings Saved',
        `Active search config: ${res.config.model.toUpperCase()} + ${res.config.matching} (Top-${res.config.top_k}) on "${res.config.index_name}".`
      );
    } catch (err) {
      onNotify?.('error', 'Save Failed', err.message || 'Could not save search config.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadPart2Corpus = async () => {
    setLoadingCorpus(true);
    try {
      const res = await api.loadPart2Corpus();
      onDatasetLoaded?.(res.dataset_name, res.count);
    } catch (err) {
      onNotify?.('error', 'Load Failed', err.message || 'Could not load 1,050-doc Part 2 corpus.');
    } finally {
      setLoadingCorpus(false);
    }
  };

  const handleExportClasses = async () => {
    try {
      const res = await api.exportClassesJson();
      setClassesCount(res.num_documents);
      onNotify?.('success', 'classes.json Exported', res.message);
    } catch (err) {
      onNotify?.('error', 'Export Failed', err.message || 'Could not export classes.json.');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-zinc-900 text-white font-mono text-[11px] font-bold">
              06
            </span>
            <h2 className="text-base sm:text-lg font-bold text-zinc-950 tracking-tight">
              Search Parameters &amp; Part 2 Corpus Controls
            </h2>
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Configure the working index, weighting model, matching function, query limit, and Top-K used by the Search Portal
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLoadPart2Corpus}
            disabled={loadingCorpus}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-semibold text-zinc-800 cursor-pointer disabled:opacity-50"
          >
            <Database className="w-3.5 h-3.5" />
            {loadingCorpus ? 'Loading...' : 'Load 1,050-Doc Corpus'}
          </button>
          <button
            type="button"
            onClick={handleExportClasses}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-800 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-emerald-600" />
            Export classes.json ({classesCount})
          </button>
        </div>
      </div>

      <form onSubmit={handleSave} className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Working Index */}
        <div>
          <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
            Working Saved Index
          </label>
          <div className="flex gap-1.5">
            <select
              value={config.index_name}
              onChange={(e) => setConfig({ ...config, index_name: e.target.value })}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
            >
              {savedIndexes.length === 0 && (
                <option value={config.index_name}>{config.index_name}</option>
              )}
              {savedIndexes.map((idx) => (
                <option key={idx.name} value={idx.name}>
                  {idx.name} ({idx.num_documents} docs / {idx.vocabulary_size} terms)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={loadConfig}
              title="Refresh saved indexes"
              className="px-2.5 rounded-lg border border-zinc-200 hover:bg-zinc-50 text-zinc-600 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Weighting Model */}
        <div>
          <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
            Weighting Model
          </label>
          <select
            value={config.model}
            onChange={(e) => setConfig({ ...config, model: e.target.value })}
            disabled={config.matching.startsWith('boolean_')}
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-zinc-900"
          >
            {Object.entries(MODEL_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          {config.matching.startsWith('boolean_') && (
            <p className="text-[11px] text-amber-700 mt-1">Boolean mode automatically uses BoW.</p>
          )}
        </div>

        {/* Matching Function */}
        <div>
          <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
            Matching Function
          </label>
          <select
            value={config.matching}
            onChange={(e) => setConfig({ ...config, matching: e.target.value })}
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
          >
            {Object.entries(MATCHING_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {/* Max Query Terms */}
        <div>
          <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
            Max Query Terms (Post-Preprocessing)
          </label>
          <input
            type="number"
            min={1}
            max={100}
            value={config.max_query_terms}
            onChange={(e) =>
              setConfig({ ...config, max_query_terms: Number(e.target.value) || 1 })
            }
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-mono text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
          />
        </div>

        {/* Overflow Behavior */}
        <div>
          <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
            If Query Exceeds Max Terms
          </label>
          <select
            value={config.overflow_behavior}
            onChange={(e) => setConfig({ ...config, overflow_behavior: e.target.value })}
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
          >
            <option value="truncate">Truncate to max terms</option>
            <option value="reject">Reject with error message</option>
          </select>
        </div>

        {/* Top-K */}
        <div>
          <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
            Variable K (Top-K Displayed Results)
          </label>
          <div className="flex items-center gap-2">
            {[5, 10, 20].map((kVal) => (
              <button
                key={kVal}
                type="button"
                onClick={() => setConfig({ ...config, top_k: kVal })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  config.top_k === kVal
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                }`}
              >
                Top {kVal}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={100}
              value={config.top_k}
              onChange={(e) => setConfig({ ...config, top_k: Number(e.target.value) || 10 })}
              className="w-16 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-mono text-zinc-900"
            />
          </div>
        </div>

        <div className="md:col-span-2 lg:col-span-3 flex items-center justify-between pt-2 border-t border-zinc-100">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Sliders className="w-3.5 h-3.5" />
            <span>
              Settings are persisted in <code className="text-zinc-700">search_config.json</code> and enforced live in the Search Portal.
            </span>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving ? <CheckCircle2 className="w-3.5 h-3.5 animate-pulse" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save Search Parameters'}
          </button>
        </div>
      </form>
    </div>
  );
}
