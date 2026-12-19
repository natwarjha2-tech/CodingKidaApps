import { useState, useRef, useEffect, type ReactNode, type ComponentRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Modal } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import * as FileSystem from 'expo-file-system/legacy';
import { mediaApi } from '@/api';
import { Colors, Spacing, Typography, FontWeight, Radius } from '@/theme';

interface PdfViewerProps {
  visible: boolean;
  pdfUrl: string;
  onClose: () => void;
  /** Optional action bar under the document (e.g. certificate Download / Share). */
  footer?: ReactNode;
  /** Header title (default "📄 Document"). */
  title?: string;
  /** Allow screenshots (default false — protected lesson PDFs). */
  allowCapture?: boolean;
}

// The viewer page is given the website's origin, the same origin the website's
// own pdf.js viewer loads these files from, so storage serves them to it.
const SITE = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'https://www.codingkida.com';

/** Lower-case file extension of a URL or path, ignoring any ?query. */
function fileExt(u: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(String(u || '').split('?')[0].split('#')[0]);
  return m ? m[1].toLowerCase() : '';
}
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
const OFFICE_EXT = ['ppt', 'pptx', 'doc', 'docx', 'xls', 'xlsx'];

/** JS string literal that is safe inside an inline <script>. */
function jsString(s: string): string {
  return JSON.stringify(s).replace(/</g, '\\u003c');
}

/**
 * The viewer page: pdf.js draws each page to a <canvas> (an image, not text) →
 * no copy, no links, no "Open in…" / "Edit" / download buttons, nothing leaves
 * the app. Pages are drawn only when they come near the screen and freed again
 * when far away, so large files open without running out of memory.
 *
 *  - mode "url":  pdf.js loads the file straight from storage, page data
 *                 arriving progressively (big files show the first pages fast).
 *  - mode "data": the file's base64 is pushed in from React Native in chunks
 *                 (local/offline files, or the fallback when "url" fails).
 */
function viewerHtml(mode: 'url' | 'data', url = ''): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=3.0,user-scalable=yes">
<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
<style>
* { margin:0; padding:0; box-sizing:border-box; -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; }
body { background:#1a1a2e; overflow-x:hidden; }
.page { position:relative; width:100%; margin:8px 0; background:#fff; }
.page canvas { display:block; width:100%; height:auto; }
.num { position:absolute; top:50%; left:0; right:0; text-align:center; color:#94a3b8; font:13px sans-serif; }
#loading { color:#94a3b8; text-align:center; padding:40px; font-family:sans-serif; font-size:14px; }
</style>
</head>
<body>
<div id="loading">Loading…</div>
<div id="pages"></div>
<script>
(function () {
  var MODE = ${jsString(mode)};
  var URL_ = ${jsString(url)};
  var PIXEL = Math.min(Math.max(window.devicePixelRatio || 2, 2), 3);
  var pdfDoc = null;
  var pages = [];   // { el, state: 'empty' | 'busy' | 'drawn', task }

  function post(msg) {
    try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(msg)); } catch (e) {}
  }
  function showError(text) {
    var l = document.getElementById('loading');
    l.style.display = 'block'; l.style.color = '#ef4444'; l.textContent = text;
  }

  function draw(i) {
    var p = pages[i];
    if (!p || p.state !== 'empty') return;
    p.state = 'busy';
    pdfDoc.getPage(i + 1).then(function (page) {
      if (p.state !== 'busy') return;
      var base = page.getViewport({ scale: 1 });
      var vp = page.getViewport({ scale: (p.el.clientWidth || window.innerWidth) / base.width * PIXEL });
      var c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      p.task = page.render({ canvasContext: c.getContext('2d'), viewport: vp });
      return p.task.promise.then(function () {
        if (p.state !== 'busy') return;
        p.el.innerHTML = ''; p.el.style.height = 'auto';
        p.el.appendChild(c);
        p.state = 'drawn';
      });
    }).catch(function () { if (p.state === 'busy') p.state = 'empty'; });
  }

  // Give a far-away page its memory back; keep its height so scrolling doesn't jump.
  function free(i) {
    var p = pages[i];
    if (!p || p.state === 'empty') return;
    try { p.task && p.task.cancel(); } catch (e) {}
    var h = p.el.getBoundingClientRect().height;
    p.el.style.height = h + 'px';
    p.el.innerHTML = '<div class="num">' + (i + 1) + '</div>';
    p.state = 'empty';
  }

  function layout(pdf) {
    pdfDoc = pdf;
    pdf.getPage(1).then(function (first) {
      var vp = first.getViewport({ scale: 1 });
      var ratio = vp.height / vp.width;
      var box = document.getElementById('pages');
      var w = window.innerWidth;
      for (var i = 0; i < pdf.numPages; i++) {
        var el = document.createElement('div');
        el.className = 'page';
        el.style.height = Math.round(w * ratio) + 'px';
        el.setAttribute('data-i', String(i));
        el.innerHTML = '<div class="num">' + (i + 1) + '</div>';
        box.appendChild(el);
        pages.push({ el: el, state: 'empty', task: null });
      }
      document.getElementById('loading').style.display = 'none';
      post({ type: 'loaded', pages: pdf.numPages });

      if (!('IntersectionObserver' in window)) { for (var k = 0; k < pages.length; k++) draw(k); return; }
      var near = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) draw(+e.target.getAttribute('data-i')); });
      }, { rootMargin: '150% 0px' });
      var far = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (!e.isIntersecting) free(+e.target.getAttribute('data-i')); });
      }, { rootMargin: '600% 0px' });
      pages.forEach(function (p) { near.observe(p.el); far.observe(p.el); });
    }).catch(function () { showError('Failed to open this file.'); });
  }

  function open(src) {
    pdfjsLib.getDocument(src).promise.then(layout).catch(function (err) {
      if (MODE === 'url') post({ type: 'url-failed', message: String(err && err.message || err) });
      else showError('Failed to open this file.');
    });
  }

  if (typeof pdfjsLib === 'undefined') {
    // pdf.js itself could not load (no internet).
    showError('Could not load the viewer. Check your internet and try again.');
    post({ type: 'error' });
    return;
  }

  if (MODE === 'url') {
    open({ url: URL_, withCredentials: false });
  } else {
    // Base64 arrives in chunks from React Native (keeps the HTML tiny).
    var chunks = [];
    window.__pushPdfChunk = function (s) { chunks.push(s); };
    window.__renderPdf = function () {
      try {
        var raw = atob(chunks.join('')); chunks = [];
        var bytes = new Uint8Array(raw.length);
        for (var k = 0; k < raw.length; k++) bytes[k] = raw.charCodeAt(k);
        open({ data: bytes });
      } catch (e) { showError('Failed to open this file.'); }
    };
  }
})();
</script>
</body>
</html>`;
}

/** A single picture (study material can also be an image). */
function imageHtml(url: string): string {
  return `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=4.0,user-scalable=yes">
<style>*{margin:0;padding:0;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;}
body{background:#1a1a2e;display:flex;align-items:center;justify-content:center;min-height:100vh;}
img{max-width:100%;height:auto;display:block;pointer-events:none;}</style></head>
<body><img src="${url.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" alt=""></body></html>`;
}

type ViewerContent = { key: string; html: string; mode: 'url' | 'data' | 'image' };

/**
 * In-app document viewer — secure, nothing opens outside the app.
 * - Remote PDFs: signed URL → pdf.js inside the WebView (progressive, lazy pages).
 *   If that fails, the file is downloaded to the app cache and shown from there.
 * - Local/offline PDFs: read as base64 → pdf.js (same renderer).
 * - Images: shown in-app. Office files (PPT/DOC): a clear message (no external viewer).
 * - No save, download, copy, share or "open in" options. Works on Android + iOS.
 */
export function PdfViewer({ visible, pdfUrl, onClose, footer, title, allowCapture }: PdfViewerProps) {
  const [loading, setLoading] = useState(true);
  const [viewerContent, setViewerContent] = useState<ViewerContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Base64 of a local/cached file, pushed into the WebView after load in chunks
  // (never inlined into the HTML — that breaks large files).
  const localB64Ref = useRef<string | null>(null);
  // Signed URL of the open remote file (used by the download fallback).
  const remoteUrlRef = useRef<string | null>(null);
  const fallbackTriedRef = useRef(false);
  const webRef = useRef<ComponentRef<typeof WebView>>(null);

  // Block screenshots / screen recording while a PDF is open; restore on close.
  // Loaded lazily + guarded so a dev/build where the ExpoScreenCapture native
  // module isn't linked yet won't crash the whole screen — the protection is
  // simply skipped until the app is rebuilt with the native module included.
  useEffect(() => {
    if (!visible || allowCapture) return;
    let ScreenCapture: typeof import('expo-screen-capture') | null = null;
    try {
      ScreenCapture = require('expo-screen-capture');
    } catch {
      ScreenCapture = null;
    }
    ScreenCapture?.preventScreenCaptureAsync?.().catch(() => {});
    return () => {
      ScreenCapture?.allowScreenCaptureAsync?.().catch(() => {});
    };
  }, [visible, allowCapture]);

  /** Show a local file (path or file:// URI) with the pdf.js renderer. */
  const showLocalFile = async (path: string): Promise<boolean> => {
    const plain = path.startsWith('file://') ? path.substring(7) : path;
    let b64 = '';
    try {
      b64 = await FileSystem.readAsStringAsync(plain, { encoding: FileSystem.EncodingType.Base64 });
    } catch {
      try {
        b64 = await FileSystem.readAsStringAsync(path, { encoding: FileSystem.EncodingType.Base64 });
      } catch {
        return false;
      }
    }
    localB64Ref.current = b64;
    setViewerContent({ key: `data-${Date.now()}`, html: viewerHtml('data'), mode: 'data' });
    return true;
  };

  const handleOpen = async () => {
    if (!pdfUrl) return;
    setLoading(true);
    setError(null);
    setViewerContent(null);
    localB64Ref.current = null;
    remoteUrlRef.current = null;
    fallbackTriedRef.current = false;

    try {
      const ext = fileExt(pdfUrl);
      if (OFFICE_EXT.includes(ext)) {
        setError('This file type can’t be opened in the app yet. Please ask your teacher for a PDF copy.');
        return;
      }

      const isLocal = pdfUrl.startsWith(FileSystem.documentDirectory || '/') ||
                      pdfUrl.includes('/downloads/') ||
                      pdfUrl.startsWith('file://');

      if (isLocal) {
        if (!(await showLocalFile(pdfUrl))) setError('PDF file not found. It may have expired.');
        return;
      }

      // Remote — sign private storage URLs first (same rule as before).
      let finalUrl = pdfUrl;
      if (pdfUrl.includes('amazonaws.com') && !pdfUrl.includes('X-Amz-Signature')) {
        const res = await mediaApi.getSignedUrl(pdfUrl);
        if (res.success && res.signedUrl) {
          finalUrl = res.signedUrl;
        } else {
          setError('Failed to load PDF.');
          return;
        }
      }
      remoteUrlRef.current = finalUrl;

      if (IMAGE_EXT.includes(ext)) {
        setViewerContent({ key: `img-${Date.now()}`, html: imageHtml(finalUrl), mode: 'image' });
      } else {
        setViewerContent({ key: `url-${Date.now()}`, html: viewerHtml('url', finalUrl), mode: 'url' });
      }
    } catch {
      setError('Failed to load PDF. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  /** The direct load failed (e.g. storage refused the in-page request): download, then show. */
  const fallbackToDownload = async () => {
    const url = remoteUrlRef.current;
    if (!url || fallbackTriedRef.current) {
      setError('Failed to load PDF. Please try again.');
      return;
    }
    fallbackTriedRef.current = true;
    setLoading(true);
    const tmp = `${FileSystem.cacheDirectory}pdfview_${Date.now()}.pdf`;
    try {
      const dl = await FileSystem.downloadAsync(url, tmp);
      if (dl.status !== 200) throw new Error(String(dl.status));
      if (!(await showLocalFile(tmp))) throw new Error('read');
    } catch {
      setError('Failed to load PDF. Please check your internet and try again.');
    } finally {
      // The bytes are already held in memory; don't leave a copy on disk.
      FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => {});
      setLoading(false);
    }
  };

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: { type?: string } = {};
    try { msg = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (msg.type === 'url-failed') fallbackToDownload();
    else if (msg.type === 'error') setError('Could not load the viewer. Check your internet and try again.');
  };

  if (visible && !viewerContent && !loading && !error) {
    handleOpen();
  }

  const close = () => {
    onClose();
    setViewerContent(null);
    setError(null);
    localB64Ref.current = null;
    remoteUrlRef.current = null;
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={close}
      onShow={handleOpen}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={close}>
            <Text style={styles.closeBtn}>✕ Close</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{title || '📄 Document'}</Text>
          <View style={{ width: 60 }} />
        </View>

        {/* Content */}
        {loading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.loadingText}>Loading PDF...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorState}>
            <Text style={styles.errorIcon}>⚠️</Text>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={handleOpen}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : viewerContent ? (
          <WebView
            key={viewerContent.key}
            ref={webRef}
            source={{ html: viewerContent.html, baseUrl: SITE }}
            style={styles.webview}
            startInLoadingState
            renderLoading={() => (
              <View style={styles.webviewLoading}>
                <ActivityIndicator size="large" color={Colors.primary} />
              </View>
            )}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            originWhitelist={['*']}
            allowFileAccess={true}
            // Nothing in the viewer may open another page, window or app.
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={(request: { url: string }) => {
              const u = request.url;
              if (u.startsWith('about:') || u.startsWith('data:') || u.startsWith('blob:')) return true;
              if (u === SITE || u === `${SITE}/`) return true; // the viewer page itself
              return false;
            }}
            onMessage={onMessage}
            onLoadEnd={() => {
              // Stream a local/cached file's base64 into the page, then render.
              const b64 = localB64Ref.current;
              if (viewerContent.mode !== 'data' || !b64 || !webRef.current) return;
              const CHUNK = 64 * 1024; // 64KB per inject — safe for the JS bridge
              for (let i = 0; i < b64.length; i += CHUNK) {
                const part = b64.slice(i, i + CHUNK).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                webRef.current.injectJavaScript(`window.__pushPdfChunk('${part}');true;`);
              }
              webRef.current.injectJavaScript('window.__renderPdf && window.__renderPdf();true;');
              // Free the RN-side copy once handed off.
              localB64Ref.current = null;
            }}
          />
        ) : null}
        {footer}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    paddingTop: 48, // Safe area for status bar + gesture area
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.bg2,
  },
  closeBtn: { color: Colors.danger, fontSize: Typography.sm, fontWeight: FontWeight.bold },
  headerTitle: { color: Colors.white, fontSize: Typography.base, fontWeight: FontWeight.bold },
  webview: { flex: 1 },
  webviewLoading: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { color: Colors.muted, fontSize: Typography.sm },
  errorState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.xl },
  errorIcon: { fontSize: 48, marginBottom: Spacing.md },
  errorText: { color: Colors.danger, fontSize: Typography.sm, marginBottom: Spacing.lg, textAlign: 'center' },
  retryBtn: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.sm },
  retryText: { color: Colors.white, fontSize: Typography.sm, fontWeight: FontWeight.bold },
});
