import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar';
import DatasetSection from './components/DatasetSection';
import PipelineSection from './components/PipelineSection';
import MetricsSection from './components/MetricsSection';
import IndexExplorer from './components/IndexExplorer';
import ExportSection from './components/ExportSection';
import ToastContainer from './components/ToastContainer';
import DocumentQuickPeek from './components/DocumentQuickPeek';
import AdminSearchConfigSection from './components/AdminSearchConfigSection';
import EvaluationDashboardSection from './components/EvaluationDashboardSection';
import SearchPortal from './components/SearchPortal';
import LandingAuthScreen from './components/LandingAuthScreen';
import { api } from './services/api';

const DEFAULT_PLAYGROUND_TEXT = `<REUTERS><TITLE>BAHIA COCOA TRADERS</TITLE><BODY>The 15 Brazilian exporters were selling cocoa beans quickly, while European buyers bought 180,000 bags from the banks!</BODY></REUTERS>`;

export default function App() {
  const [datasetName, setDatasetName] = useState('Reuters-21578 Sample (20 Documents)');
  const [docCount, setDocCount] = useState(20);
  const [backendOnline, setBackendOnline] = useState(false);

  const [stepOrder, setStepOrder] = useState([
    'tag_cleaning',
    'normalisation',
    'stopwords_removal',
    'stemming'
  ]);

  const [playgroundText, setPlaygroundText] = useState(DEFAULT_PLAYGROUND_TEXT);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isIndexed, setIsIndexed] = useState(false);
  const [vocabSize, setVocabSize] = useState(0);
  const [metricsData, setMetricsData] = useState(null);
  const [executionTime, setExecutionTime] = useState(0);
  const [totalTokens, setTotalTokens] = useState(0);
  const [appLoading, setAppLoading] = useState(false);
  const [activeCheckpointName, setActiveCheckpointName] = useState('');

  // Global admin-only auth state & entry screen
  const [authToken, setAuthToken] = useState(() => localStorage.getItem('reuters_auth_token') || '');
  const [authUser, setAuthUser] = useState(() => localStorage.getItem('reuters_auth_user') || '');
  const [authRole, setAuthRole] = useState(() => localStorage.getItem('reuters_auth_role') || '');
  const isAdmin = Boolean(authToken && authUser && authRole === 'admin');

  const [hasEnteredApp, setHasEnteredApp] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'search') return true;
    return Boolean(localStorage.getItem('reuters_auth_token') && localStorage.getItem('reuters_auth_role') === 'admin');
  });
  const [showAuthScreen, setShowAuthScreen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const hasValidAdmin = Boolean(
      localStorage.getItem('reuters_auth_token') && localStorage.getItem('reuters_auth_role') === 'admin'
    );
    if (params.get('mode') === 'search') return false;
    if ((params.get('mode') === 'admin' || params.get('stage')) && !hasValidAdmin) return true;
    return !hasValidAdmin;
  });

  // Workspace navigation state (Admin Studio requires validated admin auth; Guests stay in Search Portal)
  const [appMode, setAppMode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const hasValidAdmin = Boolean(
      localStorage.getItem('reuters_auth_token') && localStorage.getItem('reuters_auth_role') === 'admin'
    );
    if (hasValidAdmin && (params.get('stage') || params.get('mode') === 'admin')) return 'admin';
    return 'search';
  });
  const [viewMode, setViewMode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('stage') ? 'tabs' : 'scroll';
  }); // 'scroll' | 'tabs'
  const [activeStage, setActiveStage] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('stage') || 'corpus';
  });

  // Floating Toasts & Document Quick-Peek Slide-over
  const [toasts, setToasts] = useState([]);
  const [quickPeek, setQuickPeek] = useState(null);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((type, title, text) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4600);
  }, []);

  // Navigate to a specific stage smoothly
  const navigateToStage = useCallback(
    (stageId) => {
      setActiveStage(stageId);
      if (viewMode === 'scroll') {
        requestAnimationFrame(() => {
          const el = document.getElementById(`section-${stageId}`);
          if (el) {
            const y = el.getBoundingClientRect().top + window.scrollY - 128;
            window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
          }
        });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [viewMode]
  );

  const handleClearAuth = useCallback(() => {
    localStorage.removeItem('reuters_auth_token');
    localStorage.removeItem('reuters_auth_user');
    localStorage.removeItem('reuters_auth_role');
    setAuthToken('');
    setAuthUser('');
    setAuthRole('');
    setAppMode('search');
  }, []);

  // Hydrate backend health + verify stored admin session + restore index metrics if admin
  useEffect(() => {
    let cancelled = false;

    const verifyAndHydrate = async () => {
      let verifiedAdmin = isAdmin;
      if (authToken) {
        try {
          const me = await api.getMyProfile(authToken);
          if (!cancelled && me?.role === 'admin' && me?.validated === true) {
            verifiedAdmin = true;
          } else if (!cancelled) {
            verifiedAdmin = false;
            handleClearAuth();
          }
        } catch {
          if (!cancelled) {
            verifiedAdmin = false;
            handleClearAuth();
          }
        }
      }

      try {
        const data = await api.checkHealth();
        if (cancelled) return;
        setBackendOnline(true);
        if (data.num_documents > 0) {
          setDocCount(data.num_documents);
          setDatasetName(data.dataset_loaded || 'Reuters-21578 Sample');
        }
        if (data.has_index && verifiedAdmin) {
          try {
            const existing = await api.getMetrics();
            if (cancelled) return;
            setIsIndexed(true);
            setMetricsData(existing.metrics);
            setVocabSize(existing.vocabulary_size || existing.metrics?.vocabulary_size || 0);
            setExecutionTime(existing.execution_time_ms || 0);
            setTotalTokens(existing.total_tokens_processed || 0);
            if (existing.pipeline_steps?.length) {
              setStepOrder(existing.pipeline_steps);
            }
          } catch (e) {
            console.warn('Could not hydrate active index metrics:', e);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setBackendOnline(false);
          console.warn('Backend server not yet ready:', err);
        }
      }
    };

    verifyAndHydrate();
    return () => { cancelled = true; };
  }, [authToken, isAdmin, handleClearAuth]);

  // Track active section while scrolling in Studio Scroll mode
  useEffect(() => {
    if (viewMode !== 'scroll') return;

    const ids = ['corpus', 'pipeline', 'metrics', 'explorer', 'export', 'search-config', 'evaluation'];
    const handleScroll = () => {
      const offset = 180;
      for (let i = ids.length - 1; i >= 0; i--) {
        const el = document.getElementById(`section-${ids[i]}`);
        if (el && el.getBoundingClientRect().top <= offset) {
          setActiveStage(ids[i]);
          return;
        }
      }
      setActiveStage('corpus');
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [viewMode]);

  // Trigger Multi-Model Index Generation
  const handleGenerateIndexes = async () => {
    setIsGenerating(true);
    try {
      const res = await api.generateIndexes(stepOrder);
      setIsIndexed(true);
      setBackendOnline(true);
      setVocabSize(res.vocabulary_size);
      setMetricsData(res.metrics);
      setExecutionTime(res.execution_time_ms);
      setTotalTokens(res.total_tokens_processed);
      setActiveCheckpointName('');

      addToast(
        'success',
        'Multi-Model Indexing Complete',
        `Built BoW, F, TF & TF-IDF indexes (${res.vocabulary_size.toLocaleString()} terms across ${res.num_documents} docs) in ${res.execution_time_ms} ms.`
      );

      navigateToStage('metrics');
    } catch (err) {
      addToast('error', 'Indexing Failed', err.message || 'Error generating indexes.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDatasetLoaded = (name, count) => {
    setDatasetName(name);
    setDocCount(count);
    setBackendOnline(true);
    setIsIndexed(false);
    setMetricsData(null);
    setVocabSize(0);
    setTotalTokens(0);
    setActiveCheckpointName('');
    addToast(
      'success',
      'Corpus Ingested',
      `Loaded ${count} documents from "${name}". Configure your NLP pipeline to build indexes.`
    );
  };

  const handleSendDocToPipeline = useCallback(
    (docText) => {
      if (!docText) return;
      const snippet = docText.length > 900 ? `${docText.slice(0, 900)}...` : docText;
      setPlaygroundText(snippet);
      navigateToStage('pipeline');
      addToast(
        'info',
        'Loaded into NLP Dry-Run Tester',
        'Document snippet transferred to Stage 2 live playground.'
      );
    },
    [navigateToStage, addToast]
  );

  const handleIndexLoadedFromDisk = (loadRes, filename) => {
    setIsIndexed(true);
    setBackendOnline(true);
    setMetricsData(loadRes.metrics);
    setVocabSize(loadRes.metrics.vocabulary_size);
    setDocCount(loadRes.metrics.num_documents);
    if (loadRes.metadata?.name) {
      setDatasetName(`Checkpoint: ${loadRes.metadata.name}`);
      setActiveCheckpointName(filename || loadRes.metadata.name);
    }
    if (loadRes.metadata?.pipeline_steps) {
      setStepOrder(loadRes.metadata.pipeline_steps);
    }
    addToast(
      'success',
      'Checkpoint Restored',
      `Loaded "${loadRes.metadata?.name || filename}" (${loadRes.metrics.vocabulary_size} terms) into active memory.`
    );
  };

  const handleAuthSuccess = useCallback(
    (token, username, role = 'admin') => {
      localStorage.setItem('reuters_auth_token', token);
      localStorage.setItem('reuters_auth_user', username);
      localStorage.setItem('reuters_auth_role', role);
      setAuthToken(token);
      setAuthUser(username);
      setAuthRole(role);
      setShowAuthScreen(false);
      setHasEnteredApp(true);
      const params = new URLSearchParams(window.location.search);
      const wantsAdmin = params.get('mode') === 'admin' || Boolean(params.get('stage'));
      setAppMode(wantsAdmin ? 'admin' : 'search');
      addToast('success', 'Admin Signed In', `Welcome back, ${username}!`);
    },
    [addToast]
  );

  const handleSetAppMode = useCallback(
    (nextMode) => {
      if (nextMode === 'admin' && !isAdmin) {
        setShowAuthScreen(true);
        addToast('info', 'Admin Access Required', 'Sign in with a database-validated admin account to open Admin Studio.');
        return;
      }
      setAppMode(nextMode);
    },
    [isAdmin, addToast]
  );

  const handleLogout = useCallback(async () => {
    if (authToken) await api.logoutUser(authToken).catch(() => {});
    handleClearAuth();
    addToast('info', 'Signed Out', 'You are now browsing in Guest mode.');
  }, [authToken, handleClearAuth, addToast]);

  const shouldRender = (stageId) => viewMode === 'scroll' || activeStage === stageId;

  if (showAuthScreen) {
    return (
      <>
        <LandingAuthScreen
          onAuthSuccess={handleAuthSuccess}
          onContinueGuest={() => {
            setShowAuthScreen(false);
            setHasEnteredApp(true);
            setAppMode('search');
          }}
          canCancel={hasEnteredApp}
          onCancel={() => setShowAuthScreen(false)}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="min-h-screen studio-canvas text-zinc-900 flex flex-col font-sans selection:bg-zinc-900 selection:text-white">
      {/* Sticky Header & Workflow Rail */}
      <Navbar
        datasetName={datasetName}
        docCount={docCount}
        isIndexed={isIndexed}
        vocabSize={vocabSize}
        backendOnline={backendOnline}
        activeStepCount={stepOrder.length}
        appMode={isAdmin ? appMode : 'search'}
        setAppMode={handleSetAppMode}
        viewMode={viewMode}
        setViewMode={setViewMode}
        activeStage={activeStage}
        onSelectStage={navigateToStage}
        authUser={isAdmin ? authUser : ''}
        isAdmin={isAdmin}
        onOpenLogin={() => setShowAuthScreen(true)}
        onLogout={handleLogout}
      />

      {/* Main Studio Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-14 space-y-6">
        {!isAdmin || appMode === 'search' ? (
          <SearchPortal
            onNotify={addToast}
            token={isAdmin ? authToken : ''}
            username={isAdmin ? authUser : ''}
            onClearAuth={handleClearAuth}
            onRequestLogin={() => setShowAuthScreen(true)}
            onInspectDocument={(docId, highlightTerm, weight, modelLabel) =>
              setQuickPeek({ docId, highlightTerm, weight, modelLabel })
            }
          />
        ) : (
        <>
        {/* 1. Dataset Ingestion & Corpus Explorer */}
        {shouldRender('corpus') && (
          <section id="section-corpus" className="scroll-mt-32">
            <DatasetSection
              datasetName={datasetName}
              docCount={docCount}
              onDatasetLoaded={handleDatasetLoaded}
              onSendToPipeline={handleSendDocToPipeline}
              onNotify={addToast}
              loading={appLoading}
              setLoading={setAppLoading}
            />
          </section>
        )}

        {/* 2. Dynamic NLP Pipeline Studio */}
        {shouldRender('pipeline') && (
          <section id="section-pipeline" className="scroll-mt-32">
            <PipelineSection
              stepOrder={stepOrder}
              setStepOrder={setStepOrder}
              testText={playgroundText}
              setTestText={setPlaygroundText}
              onGenerateIndexes={handleGenerateIndexes}
              isGenerating={isGenerating}
              docCount={docCount}
            />
          </section>
        )}

        {/* 3. Post-Indexing Metrics & Deep RAM Benchmark */}
        {shouldRender('metrics') && (
          <section id="section-metrics" className="scroll-mt-32">
            <MetricsSection
              metricsData={metricsData}
              executionTime={executionTime}
              totalTokens={totalTokens}
              onGenerateIndexes={handleGenerateIndexes}
              isGenerating={isGenerating}
              docCount={docCount}
            />
          </section>
        )}

        {/* 4. Multi-Model Index & Heatmap Structures Explorer */}
        {shouldRender('explorer') && (
          <section id="section-explorer" className="scroll-mt-32">
            <IndexExplorer
              isIndexed={isIndexed}
              docCount={docCount}
              onGenerateIndexes={handleGenerateIndexes}
              isGenerating={isGenerating}
              onInspectDocument={(docId, highlightTerm, weight, modelLabel) =>
                setQuickPeek({ docId, highlightTerm, weight, modelLabel })
              }
            />
          </section>
        )}

        {/* 5. Disk Serialization & Persistence */}
        {shouldRender('export') && (
          <section id="section-export" className="scroll-mt-32">
            <ExportSection
              isIndexed={isIndexed}
              stepOrder={stepOrder}
              activeCheckpointName={activeCheckpointName}
              onIndexLoaded={handleIndexLoadedFromDisk}
              onCheckpointDeleted={(deletedName) => {
                if (
                  activeCheckpointName &&
                  (activeCheckpointName === deletedName ||
                    activeCheckpointName === `${deletedName}.json`)
                ) {
                  setActiveCheckpointName('');
                }
              }}
              onNotify={addToast}
            />
          </section>
        )}

        {/* 6. Search Parameters & Part 2 Corpus Controls */}
        {shouldRender('search-config') && (
          <section id="section-search-config" className="scroll-mt-32">
            <AdminSearchConfigSection
              onNotify={addToast}
              onDatasetLoaded={handleDatasetLoaded}
            />
          </section>
        )}

        {/* 7. Evaluation Dashboard & Model Comparison */}
        {shouldRender('evaluation') && (
          <section id="section-evaluation" className="scroll-mt-32">
            <EvaluationDashboardSection onNotify={addToast} />
          </section>
        )}
        </>
        )}
      </main>

      {/* Viewport-Pinned Floating Toasts */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Slide-Over Document Quick-Peek Drawer */}
      <DocumentQuickPeek
        peekInfo={quickPeek}
        onClose={() => setQuickPeek(null)}
        onSendToPipeline={isAdmin ? handleSendDocToPipeline : undefined}
      />
    </div>
  );
}
