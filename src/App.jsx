import React, { useEffect, useRef, useState } from "react";

const INITIAL_SETTINGS = {
  width: 1024,
  height: 1024,
  steps: 25,
  guidance: 4,
  seed: 42,
};

async function responseError(response) {
  const body = await response.text();
  try {
    return JSON.parse(body).detail || "Request failed.";
  } catch {
    return body || `Request failed (${response.status}).`;
  }
}

function ModeIcon({ mode }) {
  return mode === "text-to-image" ? (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 3.5h12A1.5 1.5 0 0 1 17.5 5v10a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15V5A1.5 1.5 0 0 1 4 3.5Z" />
      <path d="m3.5 13 3.7-3.8 2.5 2.5 2.1-2.1 4.7 4.5M13 6.5h.01" />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 2.5v4m0 7v4m7.5-7.5h-4m-7 0h-4m12.8-5.3-2.8 2.8m-5 5-2.8 2.8m10.6 0-2.8-2.8m-5-5L5.7 3.7" />
      <circle cx="10" cy="10" r="3" />
    </svg>
  );
}

const DEFAULT_ENDPOINT = (import.meta.env.VITE_API_URL || "").trim();
const DEFAULT_API_KEY = (import.meta.env.VITE_API_KEY || "").trim();

function App() {
  const [mode, setMode] = useState("text-to-image");
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [endpoint, setEndpoint] = useState(DEFAULT_ENDPOINT);
  const [apiToken, setApiToken] = useState(DEFAULT_API_KEY);
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [prompt, setPrompt] = useState("");
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [resultUrl, setResultUrl] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [progress, setProgress] = useState({ percent: 0, step: 0, total: 0, stage: "idle" });
  const [theme, setTheme] = useState(
    () => localStorage.getItem("im2im-theme") || "light",
  );
  const fileInput = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("im2im-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(
    () => () => {
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    },
    [resultUrl],
  );

  function updateSetting(event) {
    const { name, value } = event.target;
    setSettings((current) => ({ ...current, [name]: Number(value) }));
  }

  function changeFile(nextFile) {
    setGenerationError("");
    if (!nextFile) {
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    const validTypes = ["image/png", "image/jpeg", "image/webp"];
    if (!validTypes.includes(nextFile.type)) {
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setGenerationError("Choose a PNG, JPG or WebP image.");
      return;
    }
    if (nextFile.size > 20 * 1024 * 1024) {
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setGenerationError("Image must be 20 MB or smaller.");
      return;
    }
    setFile(nextFile);
  }

  async function connectToServer(rawEndpoint, rawToken) {
    setConnecting(true);
    setConnectError("");
    setConnected(false);
    const baseUrl = rawEndpoint.trim().replace(/\/+$/, "");
    try {
      const response = await fetch(`${baseUrl}/health`, {
        headers: {
          Authorization: `Bearer ${rawToken.trim()}`,
          "ngrok-skip-browser-warning": "true",
        },
      });
      if (!response.ok) throw new Error(await responseError(response));
      const health = await response.json();
      if (!health.ready) throw new Error("The Colab model is not ready.");
      setEndpoint(baseUrl);
      setConnected(true);
    } catch (error) {
      setConnectError(
        error instanceof TypeError
          ? "Could not connect. Check the URL, token, and that the Colab cell is running."
          : error.message,
      );
    } finally {
      setConnecting(false);
    }
  }

  useEffect(() => {
    if (DEFAULT_ENDPOINT && DEFAULT_API_KEY) {
      connectToServer(DEFAULT_ENDPOINT, DEFAULT_API_KEY);
    }
  }, []);

  async function connect(event) {
    event.preventDefault();
    await connectToServer(endpoint, apiToken);
  }

  useEffect(() => {
    if (!generating || !endpoint) return undefined;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(`${endpoint}/progress`, {
          headers: {
            Authorization: `Bearer ${apiToken.trim()}`,
            "ngrok-skip-browser-warning": "true",
          },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active && data.active) {
          setProgress({
            percent: Number(data.percent) || 0,
            step: Number(data.step) || 0,
            total: Number(data.total) || settings.steps,
            stage: data.stage || "denoising",
          });
        }
      } catch {
        // Ignore transient polling errors while generating.
      }
    };
    poll();
    const timer = setInterval(poll, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [generating, endpoint, apiToken, settings.steps]);

  async function generate(event) {
    event.preventDefault();
    setGenerationError("");
    if (!connected) {
      setGenerationError("Connect to your Colab runtime first.");
      return;
    }
    if (!prompt.trim()) {
      setGenerationError("Write a prompt first.");
      return;
    }
    if (mode === "image-to-image" && !file) {
      setGenerationError("Choose an input image first.");
      return;
    }

    const formData = new FormData();
    formData.set("mode", mode);
    formData.set("prompt", prompt.trim());
    formData.set("steps", String(settings.steps));
    formData.set("guidance", String(settings.guidance));
    formData.set("seed", String(settings.seed));
    if (mode === "text-to-image") {
      formData.set("width", String(settings.width));
      formData.set("height", String(settings.height));
    } else {
      formData.set("image", file);
    }

    setProgress({ percent: 0, step: 0, total: settings.steps, stage: "encoding" });
    setGenerating(true);
    try {
      const response = await fetch(`${endpoint}/generate`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken.trim()}`,
          "ngrok-skip-browser-warning": "true",
        },
        body: formData,
      });
      if (!response.ok) throw new Error(await responseError(response));
      if (!response.headers.get("content-type")?.startsWith("image/")) {
        throw new Error("Colab returned an unexpected response.");
      }
      const nextResult = URL.createObjectURL(await response.blob());
      setResultUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return nextResult;
      });
    } catch (error) {
      setGenerationError(
        error instanceof TypeError
          ? "Lost the Colab connection. Check that the runtime is still running."
          : error.message,
      );
    } finally {
      setGenerating(false);
      setProgress({ percent: 0, step: 0, total: 0, stage: "idle" });
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Im2Im Studio">
          <span className="brand-icon">i</span>
          <span>im2im<span className="brand-light"> studio</span></span>
        </a>
        <div className="topbar-right">
          <span className={`connection-state ${connected ? "is-connected" : ""}`}>
            <span className="state-dot" />
            {connected ? "Colab ready" : "Colab offline"}
          </span>
          <button
            className="theme-toggle"
            type="button"
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          >
            {theme === "light" ? "☾" : "☀"}
          </button>
        </div>
      </header>

      <section className="intro">
        <div className="intro-copy">
          <span className="kicker"><span className="sparkle">✳</span> QWEN IMAGE 2.1</span>
          <h1>Bring your ideas<br />into <span>focus.</span></h1>
          <p>Generate a new image or reimagine one you already have.</p>
        </div>
        <div className="intro-art" aria-hidden="true">
          <span className="art-orbit orbit-one" />
          <span className="art-orbit orbit-two" />
          <span className="art-core"><span>✳</span></span>
          <span className="art-dot dot-one" />
          <span className="art-dot dot-two" />
        </div>
      </section>

      <section className="connect-panel">
        <div className="connect-title">
          <span className="connect-icon" aria-hidden="true">↗</span>
          <div>
            <h2>Connect your Colab</h2>
            <p>Run the new notebook, then paste its URL and API key.</p>
          </div>
        </div>
        <form className="connect-form" onSubmit={connect}>
          <label className="sr-only" htmlFor="colab-url">Colab ngrok URL</label>
          <input
            id="colab-url"
            type="url"
            placeholder="https://your-tunnel.ngrok-free.app"
            value={endpoint}
            onChange={(event) => {
              setEndpoint(event.target.value);
              setConnected(false);
            }}
            required
          />
          <label className="sr-only" htmlFor="colab-token">API key</label>
          <input
            id="colab-token"
            type="password"
            placeholder="Colab API key"
            value={apiToken}
            onChange={(event) => {
              setApiToken(event.target.value);
              setConnected(false);
            }}
            required
          />
          <button className="button button-connect" type="submit" disabled={connecting}>
            {connecting ? "Connecting…" : connected ? "Connected ✓" : "Connect"}
          </button>
        </form>
        {connectError && <p className="inline-error">{connectError}</p>}
      </section>

      <section className="workspace">
        <form className="create-panel" onSubmit={generate}>
          <div className="panel-heading">
            <div>
              <span className="kicker">CREATE</span>
              <h2>Make an image</h2>
            </div>
          </div>

          <div className="mode-tabs" role="group" aria-label="Image mode">
            {[
              ["text-to-image", "Text to image"],
              ["image-to-image", "Image to image"],
            ].map(([value, label]) => (
              <button
                className={`mode-tab ${mode === value ? "active" : ""}`}
                key={value}
                type="button"
                onClick={() => {
                  setMode(value);
                  setGenerationError("");
                }}
                aria-pressed={mode === value}
              >
                <ModeIcon mode={value} />
                {label}
              </button>
            ))}
          </div>

          {mode === "image-to-image" && (
            <div
              className={`upload-box ${previewUrl ? "has-image" : ""}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                changeFile(event.dataTransfer.files[0]);
              }}
            >
              <input
                ref={fileInput}
                className="sr-only"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => changeFile(event.target.files[0])}
              />
              {previewUrl ? (
                <>
                  <img className="input-preview" src={previewUrl} alt="Input preview" />
                  <div className="file-info">
                    <span className="file-name">{file.name}</span>
                    <button className="text-button" type="button" onClick={() => changeFile(null)}>
                      Remove
                    </button>
                  </div>
                </>
              ) : (
                <button className="upload-prompt" type="button" onClick={() => fileInput.current?.click()}>
                  <span className="upload-symbol">↑</span>
                  <span><strong>Choose an image</strong><small>or drag and drop · PNG, JPG, WebP</small></span>
                </button>
              )}
            </div>
          )}

          <label className="field-label" htmlFor="prompt">Your prompt</label>
          <textarea
            id="prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={mode === "text-to-image"
              ? "Describe the image you want to create…"
              : "Describe how you want to change the image…"}
            rows={5}
            maxLength={4000}
          />

          <details className="settings">
            <summary><span>Generation settings</span><span className="settings-summary">Optional</span></summary>
            <div className="settings-grid">
              {mode === "text-to-image" && (
                <>
                  <label>Width
                    <select name="width" value={settings.width} onChange={updateSetting}>
                      {[768, 1024, 1280].map((value) => <option key={value}>{value}</option>)}
                    </select>
                  </label>
                  <label>Height
                    <select name="height" value={settings.height} onChange={updateSetting}>
                      {[768, 1024, 1280].map((value) => <option key={value}>{value}</option>)}
                    </select>
                  </label>
                </>
              )}
              <label>Steps
                <input name="steps" type="number" min="1" max="50" value={settings.steps} onChange={updateSetting} />
              </label>
              <label>Guidance
                <input name="guidance" type="number" min="1" max="10" step="0.5" value={settings.guidance} onChange={updateSetting} />
              </label>
              <label className="seed-setting">Seed
                <input name="seed" type="number" min="0" max="4294967295" value={settings.seed} onChange={updateSetting} />
              </label>
            </div>
          </details>

          {generationError && <p className="inline-error">{generationError}</p>}
          <button
            className={`button button-generate ${generating ? "is-generating" : ""}`}
            type="submit"
            disabled={generating || !connected}
            aria-busy={generating}
          >
            {generating ? (
              <>
                <span
                  className={`generate-progress-fill ${progress.step === 0 ? "is-indeterminate" : ""}`}
                  style={{ width: `${progress.step === 0 ? 100 : Math.max(4, progress.percent)}%` }}
                />
                <span className="generate-progress-label">
                  {progress.stage === "decoding" || progress.percent >= 100
                    ? "Finalizing · 100%"
                    : progress.step > 0
                      ? `Generating · ${progress.percent}% (${progress.step}/${progress.total})`
                      : "Preparing prompt · 0%"}
                </span>
              </>
            ) : (
              <>Generate image <span className="button-arrow">↗</span></>
            )}
          </button>
        </form>

        <section className={`result-panel ${resultUrl ? "has-result" : ""}`} aria-live="polite">
          {resultUrl ? (
            <>
              <div className="result-heading">
                <div><span className="kicker">YOUR CREATION</span><h2>Ready to view</h2></div>
                <a className="download-button" href={resultUrl} download="im2im-result.png" aria-label="Download generated image">↓</a>
              </div>
              <img className="result-image" src={resultUrl} alt="Generated result" />
            </>
          ) : (
            <div className="empty-result">
              <div className="empty-art">
                <span className="empty-sun" />
                <span className="empty-mountain mountain-back" />
                <span className="empty-mountain mountain-front" />
              </div>
              <h2>Your canvas is waiting</h2>
              <p>Your generated image will appear here.</p>
            </div>
          )}
        </section>
      </section>

      <footer>
        <span>Im2Im Studio</span>
        <span>GPU powered by your Colab runtime</span>
      </footer>
    </main>
  );
}

export default App;
