import React, { useEffect, useRef, useState } from "react";

const MODELS = [
  {
    id: "qwen-2.1",
    label: "Qwen Image 2.1 · Omni",
    kicker: "QWEN IMAGE 2.1 · OMNI UNCENSORED",
    mediaKind: "image",
    supportsTextToMedia: true,
    supportsMultiRef: true,
    hasLora: true,
    presets: {
      "text-to-image": { steps: 25, guidance: 4, loraWeight: 1.0, strength: 0.75 },
      "image-to-image": { steps: 25, guidance: 4, loraWeight: 0.8, strength: 0.75 },
      "multi-reference": { steps: 40, guidance: 4, loraWeight: 0.4, strength: 0.75 },
    },
  },
  {
    id: "flux-1-uncensored",
    label: "FLUX.1 Dev · Uncensored",
    kicker: "FLUX.1 DEV (12B) · ABLITERATED + LORA",
    mediaKind: "image",
    supportsTextToMedia: true,
    supportsMultiRef: false,
    hasLora: true,
    presets: {
      "text-to-image": { steps: 28, guidance: 3.5, loraWeight: 0.85, strength: 0.75 },
      "image-to-image": { steps: 28, guidance: 3.5, loraWeight: 0.85, strength: 0.75 },
    },
  },
  {
    id: "wan-2.2",
    label: "Wan 2.2 · I2V-A14B (MoE)",
    kicker: "WAN 2.2 I2V-A14B MOE · KEYFRAME TO VIDEO",
    mediaKind: "video",
    supportsTextToMedia: false,
    supportsMultiRef: false,
    hasLora: false,
    presets: {
      "image-to-image": { steps: 30, guidance: 3.5, loraWeight: 1.0, strength: 0.75 },
    },
  },
];

const VIDEO_FRAME_OPTIONS = [
  { value: 33, label: "~2 sec (33 frames)" },
  { value: 49, label: "~3 sec (49 frames)" },
  { value: 65, label: "~4 sec (65 frames)" },
  { value: 81, label: "~5 sec (81 frames · max native)" },
];

const MAX_REF_IMAGES = 6;

const INITIAL_SETTINGS = {
  width: 1024,
  height: 1024,
  videoTier: "480p",
  numFrames: 81,
  flowShift: 0,
  interpolate2x: true,
  steps: 25,
  guidance: 4,
  loraWeight: 1.0,
  strength: 0.75,
  seed: 42,
  lockAspect: true,
};

async function responseError(response) {
  const body = await response.text();
  try {
    return JSON.parse(body).detail || "Request failed.";
  } catch {
    return body || `Request failed (${response.status}).`;
  }
}

function ModeIcon({ mode, isVideo }) {
  if (isVideo && mode === "text-to-image") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="2.5" y="4" width="11.5" height="12" rx="1.8" />
        <path d="m14 8.5 3.5-2v7l-3.5-2" />
      </svg>
    );
  }
  if (isVideo && mode === "image-to-image") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="2.5" y="4" width="15" height="12" rx="1.8" />
        <path d="m8.5 7.5 4.5 2.5-4.5 2.5Z" />
      </svg>
    );
  }
  if (mode === "text-to-image") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M4 3.5h12A1.5 1.5 0 0 1 17.5 5v10a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15V5A1.5 1.5 0 0 1 4 3.5Z" />
        <path d="m3.5 13 3.7-3.8 2.5 2.5 2.1-2.1 4.7 4.5M13 6.5h.01" />
      </svg>
    );
  }
  if (mode === "multi-reference") {
    return (
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="2.5" y="5.5" width="11" height="11" rx="1.5" />
        <path d="M6.5 3.5h9.5A1.5 1.5 0 0 1 17.5 5v9.5" />
        <path d="M6 12.5 8.2 10l1.8 1.8 2-2.3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 2.5v4m0 7v4m7.5-7.5h-4m-7 0h-4m12.8-5.3-2.8 2.8m-5 5-2.8 2.8m10.6 0-2.8-2.8m-5-5L5.7 3.7" />
      <circle cx="10" cy="10" r="3" />
    </svg>
  );
}

const DEFAULT_ENDPOINT = (import.meta.env.VITE_API_URL || "").trim();
const DEFAULT_API_KEY = (import.meta.env.VITE_API_KEY || "").trim();
const DEFAULT_GEMINI_KEY = (import.meta.env.VITE_GEMINI_API_KEY || "").trim();

function App() {
  const [selectedModel, setSelectedModel] = useState("qwen-2.1");
  const [activeBackendModel, setActiveBackendModel] = useState("");
  const [switchingTo, setSwitchingTo] = useState("");
  const [switchStage, setSwitchStage] = useState("");
  const [mode, setMode] = useState("text-to-image");
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [negativePrompt, setNegativePrompt] = useState("");
  const [geminiKey, setGeminiKey] = useState(
    () => DEFAULT_GEMINI_KEY || localStorage.getItem("im2im-gemini-key") || "",
  );
  const [serverHasGeminiKey, setServerHasGeminiKey] = useState(false);
  const [autoEnhancePrompt, setAutoEnhancePrompt] = useState(false);
  const [enhancingPrompt, setEnhancingPrompt] = useState(false);
  const [endpoint, setEndpoint] = useState(DEFAULT_ENDPOINT);
  const [apiToken, setApiToken] = useState(DEFAULT_API_KEY);
  const [connected, setConnected] = useState(false);
  const [gpuName, setGpuName] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [prompt, setPrompt] = useState("");
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [refItems, setRefItems] = useState([]);
  const [resultUrl, setResultUrl] = useState("");
  const [resultMediaType, setResultMediaType] = useState("image");
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [progress, setProgress] = useState({ percent: 0, step: 0, total: 0, stage: "idle" });
  const [theme, setTheme] = useState(
    () => localStorage.getItem("im2im-theme") || "light",
  );
  const isPollingTask = useRef(false);
  const fileInput = useRef(null);
  const multiFileInput = useRef(null);
  const refItemsLatest = useRef(refItems);
  refItemsLatest.current = refItems;

  const currentModelConfig = MODELS.find((m) => m.id === selectedModel) || MODELS[0];
  const isVideoModel = currentModelConfig.mediaKind === "video";
  const isSwitchingModel = Boolean(switchingTo);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("im2im-theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("im2im-gemini-key", geminiKey);
  }, [geminiKey]);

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
      refItemsLatest.current.forEach((item) => URL.revokeObjectURL(item.url));
    },
    [],
  );

  useEffect(
    () => () => {
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    },
    [resultUrl],
  );

  function applyPresets(modelId, nextMode) {
    const modelObj = MODELS.find((m) => m.id === modelId) || MODELS[0];
    const preset = modelObj.presets[nextMode] || modelObj.presets["text-to-image"];
    if (preset) {
      setSettings((current) => ({
        ...current,
        steps: preset.steps,
        guidance: preset.guidance,
        loraWeight: preset.loraWeight,
        strength: preset.strength,
      }));
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setGenerationError("");
    applyPresets(selectedModel, nextMode);
  }

  async function requestBackendModelSwitch(nextModelId, baseUrl = endpoint, rawToken = apiToken) {
    if (!baseUrl || !rawToken) return;
    setGenerationError("");
    setSwitchingTo(nextModelId);
    setSwitchStage("Unloading previous model & loading weights…");
    try {
      const formData = new FormData();
      formData.set("model", nextModelId);
      const res = await fetch(`${baseUrl}/models/select`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${rawToken.trim()}`,
          "ngrok-skip-browser-warning": "true",
        },
        body: formData,
      });
      if (!res.ok) {
        throw new Error(await responseError(res));
      }
      const data = await res.json();
      if (data.active_model === nextModelId && !data.switching_to) {
        setActiveBackendModel(nextModelId);
        setSwitchingTo("");
        setSwitchStage("");
      } else {
        setSwitchingTo(data.switching_to || nextModelId);
        setSwitchStage(data.switch_stage || "Loading model on Colab GPU…");
      }
    } catch (error) {
      setSwitchingTo("");
      setSwitchStage("");
      setGenerationError(error.message || "Failed to switch model.");
    }
  }

  function handleModelChange(event) {
    const nextModelId = event.target.value;
    const nextModelObj = MODELS.find((m) => m.id === nextModelId) || MODELS[0];
    const resolvedMode = !nextModelObj.supportsTextToMedia
      ? "image-to-image"
      : !nextModelObj.supportsMultiRef && mode === "multi-reference"
        ? "text-to-image"
        : mode;

    setSelectedModel(nextModelId);
    setGenerationError("");
    if (resolvedMode !== mode) {
      setMode(resolvedMode);
    }
    applyPresets(nextModelId, resolvedMode);

    if (connected && activeBackendModel !== nextModelId) {
      requestBackendModelSwitch(nextModelId);
    }
  }

  useEffect(() => {
    if (!switchingTo || !connected || !endpoint) return undefined;
    let alive = true;
    const pollSwitch = async () => {
      try {
        const res = await fetch(`${endpoint}/health`, {
          headers: {
            Authorization: `Bearer ${apiToken.trim()}`,
            "ngrok-skip-browser-warning": "true",
          },
        });
        if (!res.ok || !alive) return;
        const health = await res.json();
        if (!alive) return;
        if (health.gpu) setGpuName(health.gpu);
        setServerHasGeminiKey(Boolean(health.has_gemini_key));
        if (health.switch_error) {
          setSwitchingTo("");
          setSwitchStage("");
          setGenerationError(`Model switch failed: ${health.switch_error}`);
          return;
        }
        if (health.switching_to) {
          setSwitchingTo(health.switching_to);
          setSwitchStage(health.switch_stage || "Loading model weights…");
        } else if (health.active_model) {
          setActiveBackendModel(health.active_model);
          setSwitchingTo("");
          setSwitchStage("");
        }
      } catch {
        // Ignore transient network hiccups during heavy weight loading.
      }
    };
    const timer = setInterval(pollSwitch, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [switchingTo, connected, endpoint, apiToken]);

  function updateSetting(event) {
    const { name, value, type, checked } = event.target;
    const stringFields = new Set(["videoTier"]);
    setSettings((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : stringFields.has(name) ? value : Number(value),
    }));
  }

  function validateImageFile(candidate) {
    const validTypes = ["image/png", "image/jpeg", "image/webp"];
    if (!validTypes.includes(candidate.type)) {
      return "Choose PNG, JPG or WebP images only.";
    }
    if (candidate.size > 20 * 1024 * 1024) {
      return "Each image must be 20 MB or smaller.";
    }
    return "";
  }

  function changeFile(nextFile) {
    setGenerationError("");
    if (!nextFile) {
      setFile(null);
      setPreviewUrl("");
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    const error = validateImageFile(nextFile);
    if (error) {
      setFile(null);
      setPreviewUrl("");
      if (fileInput.current) fileInput.current.value = "";
      setGenerationError(error);
      return;
    }
    setFile(nextFile);
  }

  function addRefFiles(fileList) {
    setGenerationError("");
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    for (const candidate of incoming) {
      const error = validateImageFile(candidate);
      if (error) {
        setGenerationError(error);
        if (multiFileInput.current) multiFileInput.current.value = "";
        return;
      }
    }

    setRefItems((current) => {
      const remainingSlots = MAX_REF_IMAGES - current.length;
      if (remainingSlots <= 0) {
        setGenerationError(`You can add up to ${MAX_REF_IMAGES} reference images.`);
        return current;
      }
      const accepted = incoming.slice(0, remainingSlots).map((itemFile) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file: itemFile,
        url: URL.createObjectURL(itemFile),
      }));
      if (incoming.length > remainingSlots) {
        setGenerationError(`Only the first ${MAX_REF_IMAGES} images were kept.`);
      }
      return [...current, ...accepted];
    });

    if (multiFileInput.current) multiFileInput.current.value = "";
  }

  function removeRefItem(id) {
    setGenerationError("");
    setRefItems((current) => {
      const target = current.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return current.filter((item) => item.id !== id);
    });
  }

  function moveRefItem(index, direction) {
    setRefItems((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.length) return current;
      const copy = [...current];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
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
      if (!health.ready && !health.switching_to) {
        throw new Error("The Colab model is not ready.");
      }
      setEndpoint(baseUrl);
      setGpuName(health.gpu || "");
      setServerHasGeminiKey(Boolean(health.has_gemini_key));
      if (health.active_model && MODELS.some((m) => m.id === health.active_model)) {
        setActiveBackendModel(health.active_model);
        setSelectedModel(health.active_model);
        const syncedObj = MODELS.find((m) => m.id === health.active_model);
        const syncedMode = syncedObj && !syncedObj.supportsTextToMedia
          ? "image-to-image"
          : syncedObj && !syncedObj.supportsMultiRef && mode === "multi-reference"
            ? "text-to-image"
            : mode;
        if (syncedMode !== mode) setMode(syncedMode);
        applyPresets(health.active_model, syncedMode);
      }
      if (health.switching_to) {
        setSwitchingTo(health.switching_to);
        setSwitchStage(health.switch_stage || "Loading model weights…");
      }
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
    if (!generating || !endpoint || isPollingTask.current) return undefined;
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

  async function runPromptEnhancement({ silentFallback = false } = {}) {
    if (!connected || !endpoint) {
      if (!silentFallback) setGenerationError("Connect to your Colab runtime first.");
      return null;
    }
    if (mode === "image-to-image" && !file) {
      if (!silentFallback) setGenerationError("Choose a starting frame first so the VLM can inspect it.");
      return null;
    }
    if (mode !== "image-to-image" && !prompt.trim()) {
      if (!silentFallback) setGenerationError("Write a short video idea first so the VLM can expand it.");
      return null;
    }

    if (!silentFallback) setGenerationError("");
    setEnhancingPrompt(true);
    try {
      const vlmForm = new FormData();
      vlmForm.set("mode", mode);
      vlmForm.set("prompt", prompt.trim());
      if (geminiKey.trim()) vlmForm.set("gemini_api_key", geminiKey.trim());
      if (mode === "image-to-image" && file) vlmForm.set("image", file);

      const res = await fetch(`${endpoint}/enhance-prompt`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken.trim()}`,
          "ngrok-skip-browser-warning": "true",
        },
        body: vlmForm,
      });

      if (!res.ok) {
        const msg = await responseError(res);
        if (res.status === 422 && silentFallback) {
          return null;
        }
        throw new Error(msg);
      }

      const data = await res.json();
      if (data.prompt) setPrompt(data.prompt);
      if (data.negative_prompt) setNegativePrompt(data.negative_prompt);
      return {
        prompt: data.prompt || prompt.trim(),
        negativePrompt: data.negative_prompt || negativePrompt.trim(),
      };
    } catch (err) {
      if (!silentFallback) {
        setGenerationError(err.message || "Failed to enhance prompt with Gemini VLM.");
      }
      return null;
    } finally {
      setEnhancingPrompt(false);
    }
  }

  async function sendResultToVideo() {
    if (!resultUrl || resultMediaType !== "image") return;
    setGenerationError("");
    try {
      const res = await fetch(resultUrl);
      const blob = await res.blob();
      const nextFile = new File([blob], "keyframe.png", { type: blob.type || "image/png" });
      changeFile(nextFile);
      setSelectedModel("wan-2.2");
      setMode("image-to-image");
      applyPresets("wan-2.2", "image-to-image");
      if (connected && activeBackendModel !== "wan-2.2") {
        requestBackendModelSwitch("wan-2.2");
      }
    } catch (err) {
      setGenerationError(err.message || "Could not prepare keyframe for video.");
    }
  }

  async function extendVideoClip() {
    if (!resultUrl || resultMediaType !== "video") return;
    setGenerationError("");
    try {
      const anchorBlob = await new Promise((resolve, reject) => {
        const vid = document.createElement("video");
        vid.preload = "auto";
        vid.muted = true;
        vid.playsInline = true;
        vid.src = resultUrl;
        const fail = () => reject(new Error("Could not extract the final frame from this video."));
        vid.onerror = fail;
        vid.onloadedmetadata = () => {
          const targetTime = Number.isFinite(vid.duration) && vid.duration > 0.05
            ? Math.max(0, vid.duration - 0.04)
            : 0;
          vid.currentTime = targetTime;
        };
        vid.onseeked = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = vid.videoWidth || 832;
            canvas.height = vid.videoHeight || 480;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
            canvas.toBlob((b) => (b ? resolve(b) : fail()), "image/png");
          } catch (e) {
            reject(e);
          }
        };
      });

      const nextFile = new File([anchorBlob], "last-frame-anchor.png", { type: "image/png" });
      changeFile(nextFile);
      setSelectedModel("wan-2.2");
      setMode("image-to-image");
      setSettings((current) => ({
        ...current,
        seed: (Number(current.seed) + 1) % 4294967295,
      }));
      if (connected && activeBackendModel !== "wan-2.2") {
        requestBackendModelSwitch("wan-2.2");
      }
      setTimeout(() => document.getElementById("prompt")?.focus(), 0);
    } catch (err) {
      setGenerationError(err.message || "Could not extract the last frame to extend the clip.");
    }
  }

  async function generate(event) {
    event.preventDefault();
    setGenerationError("");
    if (!connected) {
      setGenerationError("Connect to your Colab runtime first.");
      return;
    }
    const allowEmptyVlmPrompt = isVideoModel && mode === "image-to-image" && autoEnhancePrompt;
    if (!prompt.trim() && !allowEmptyVlmPrompt) {
      setGenerationError("Write a prompt first.");
      return;
    }
    if (mode === "image-to-image" && !file) {
      setGenerationError("Choose an input image first.");
      return;
    }
    if (mode === "multi-reference" && refItems.length < 2) {
      setGenerationError("Add at least 2 reference images (Image 1, Image 2…).");
      return;
    }

    setGenerating(true);
    setProgress({
      percent: 0,
      step: 0,
      total: settings.steps,
      stage: isVideoModel && autoEnhancePrompt ? "grounding_vlm" : "encoding",
    });

    try {
      let effectivePrompt = prompt.trim();
      let effectiveNegativePrompt = negativePrompt.trim();

      if (isVideoModel && autoEnhancePrompt) {
        const grounded = await runPromptEnhancement({ silentFallback: true });
        if (grounded) {
          effectivePrompt = grounded.prompt;
          effectiveNegativePrompt = grounded.negativePrompt;
        } else if (!effectivePrompt) {
          throw new Error("Gemini's cloud filter declined this frame and no manual motion prompt was provided. Write a motion prompt to run directly on Wan 2.2.");
        }
        setProgress({ percent: 0, step: 0, total: settings.steps, stage: "encoding" });
      }

      const formData = new FormData();
      formData.set("model", selectedModel);
      formData.set("mode", mode);
      formData.set("prompt", effectivePrompt);
      formData.set("negative_prompt", effectiveNegativePrompt);
      formData.set("steps", String(settings.steps));
      formData.set("guidance", String(settings.guidance));
      formData.set("lora_weight", String(settings.loraWeight));
      formData.set("strength", String(settings.strength));
      formData.set("seed", String(settings.seed));

      if (isVideoModel) {
        formData.set("num_frames", String(settings.numFrames));
        formData.set("flow_shift", String(settings.flowShift));
        formData.set("interpolate_2x", String(settings.interpolate2x));
        formData.set("video_tier", settings.videoTier);
        formData.set("image", file);
      } else if (mode === "text-to-image") {
        formData.set("width", String(settings.width));
        formData.set("height", String(settings.height));
      } else if (mode === "image-to-image") {
        formData.set("image", file);
      } else {
        formData.set("lock_aspect", String(settings.lockAspect));
        if (!settings.lockAspect) {
          formData.set("width", String(settings.width));
          formData.set("height", String(settings.height));
        }
        refItems.forEach((item) => {
          formData.append("images", item.file);
        });
      }

      const response = await fetch(`${endpoint}/generate`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken.trim()}`,
          "ngrok-skip-browser-warning": "true",
        },
        body: formData,
      });
      if (!response.ok) throw new Error(await responseError(response));

      const contentType = response.headers.get("content-type") || "";
      let resultBlob;
      let isVideoResp = false;

      if (contentType.startsWith("video/") || contentType.startsWith("image/")) {
        // Fallback for older synchronous Colab backend
        isVideoResp = contentType.startsWith("video/");
        resultBlob = await response.blob();
      } else {
        // Asynchronous job architecture
        isPollingTask.current = true;
        const resJson = await response.json();
        const taskId = resJson.task_id;
        if (!taskId) {
          throw new Error("No task ID returned by Colab server.");
        }

        let finished = false;
        let consecutiveFailures = 0;

        while (!finished) {
          await new Promise((r) => setTimeout(r, 1500));
          try {
            const pollRes = await fetch(`${endpoint}/tasks/${taskId}`, {
              headers: {
                Authorization: `Bearer ${apiToken.trim()}`,
                "ngrok-skip-browser-warning": "true",
              },
            });
            if (!pollRes.ok) {
              consecutiveFailures += 1;
              if (consecutiveFailures > 25) {
                throw new Error(await responseError(pollRes));
              }
              continue;
            }
            consecutiveFailures = 0;
            const taskData = await pollRes.json();
            setProgress({
              percent: Number(taskData.percent) || 0,
              step: Number(taskData.step) || 0,
              total: Number(taskData.total) || settings.steps,
              stage: taskData.stage || "generating",
            });

            if (taskData.status === "completed") {
              finished = true;
            } else if (taskData.status === "failed") {
              throw new Error(taskData.error || "Generation failed on Colab.");
            }
          } catch (pollErr) {
            consecutiveFailures += 1;
            if (consecutiveFailures > 25) {
              throw new Error(
                pollErr instanceof TypeError
                  ? "Lost connection to Colab while polling task status."
                  : pollErr.message,
              );
            }
          }
        }

        setProgress({ percent: 100, step: settings.steps, total: settings.steps, stage: "downloading" });
        const resultRes = await fetch(`${endpoint}/tasks/${taskId}/result`, {
          headers: {
            Authorization: `Bearer ${apiToken.trim()}`,
            "ngrok-skip-browser-warning": "true",
          },
        });
        if (!resultRes.ok) throw new Error(await responseError(resultRes));
        const resContentType = resultRes.headers.get("content-type") || "";
        isVideoResp = resContentType.startsWith("video/");
        resultBlob = await resultRes.blob();
      }

      setActiveBackendModel(selectedModel);
      const nextResult = URL.createObjectURL(resultBlob);
      setResultMediaType(isVideoResp ? "video" : "image");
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
      isPollingTask.current = false;
      setGenerating(false);
      setProgress({ percent: 0, step: 0, total: 0, stage: "idle" });
    }
  }

  const busy = generating || isSwitchingModel;

  const settingsSummaryText = isVideoModel
    ? `${settings.numFrames} frames · ${settings.interpolate2x ? "32 fps" : "16 fps"} · ${settings.steps} steps`
    : `LoRA ${settings.loraWeight} · ${settings.steps} steps`;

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
            {connected ? `Colab ready${gpuName ? ` · ${gpuName}` : ""}` : "Colab offline"}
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
          <span className="kicker"><span className="sparkle">✳</span> {currentModelConfig.kicker}</span>
          <h1>Bring your ideas<br />into <span>{isVideoModel ? "motion." : "focus."}</span></h1>
          <p>Switch seamlessly between Qwen 2.1, FLUX.1 Uncensored, and Wan 2.2 Video.</p>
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
            <p>Run the notebook, then connect with its URL and API key.</p>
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
            autoComplete="new-password"
            data-1p-ignore="true"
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

      <div className="workspace">
        <form className="create-panel" onSubmit={generate}>
          <div className="panel-heading">
            <div>
              <span className="kicker">CREATE</span>
              <h2>{isVideoModel ? "Make a video" : "Make an image"}</h2>
            </div>
            <div className="model-selector-wrap">
              <label className="sr-only" htmlFor="model-select">Active AI model</label>
              <select
                id="model-select"
                className="model-select"
                value={selectedModel}
                onChange={handleModelChange}
                disabled={busy}
                title="Choose generation model (Colab automatically unloads the previous model to free VRAM)"
              >
                {MODELS.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="mode-tabs" role="group" aria-label="Generation mode">
            {[
              ["text-to-image", isVideoModel ? "Text to video" : "Text to image"],
              ["image-to-image", isVideoModel ? "Image to video" : "Image to image"],
              ["multi-reference", "Multi-image"],
            ].map(([value, label]) => {
              const disabledTab =
                (value === "multi-reference" && !currentModelConfig.supportsMultiRef) ||
                (value === "text-to-image" && !currentModelConfig.supportsTextToMedia);
              const disabledTitle = value === "multi-reference" && !currentModelConfig.supportsMultiRef
                ? "Multi-image reference requires Qwen Image 2.1"
                : value === "text-to-image" && !currentModelConfig.supportsTextToMedia
                  ? "Generate a keyframe in Qwen 2.1 or FLUX.1 first, then click Animate ↗ for Wan 2.2 I2V-A14B"
                  : undefined;
              return (
                <button
                  className={`mode-tab ${mode === value ? "active" : ""}`}
                  key={value}
                  type="button"
                  disabled={disabledTab}
                  title={disabledTitle}
                  onClick={() => switchMode(value)}
                  aria-pressed={mode === value}
                >
                  <ModeIcon mode={value} isVideo={isVideoModel} />
                  {label}
                </button>
              );
            })}
          </div>

          {mode === "image-to-image" && (
            <div
              className={`upload-box ${file && previewUrl ? "has-image" : ""}`}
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
              {file && previewUrl ? (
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
                  <span>
                    <strong>{isVideoModel ? "Choose starting frame" : "Choose an image"}</strong>
                    <small>or drag and drop · PNG, JPG, WebP</small>
                  </span>
                </button>
              )}
            </div>
          )}

          {mode === "multi-reference" && (
            <div
              className="upload-box multi-upload-box"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                addRefFiles(event.dataTransfer.files);
              }}
            >
              <input
                ref={multiFileInput}
                className="sr-only"
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => addRefFiles(event.target.files)}
              />
              {refItems.length === 0 ? (
                <button className="upload-prompt" type="button" onClick={() => multiFileInput.current?.click()}>
                  <span className="upload-symbol">↑</span>
                  <span>
                    <strong>Add reference images (Image 1, Image 2…)</strong>
                    <small>Drop 2–6 images · Image 1 sets base subject &amp; aspect ratio</small>
                  </span>
                </button>
              ) : (
                <div className="ref-grid">
                  {refItems.map((item, index) => (
                    <div className="ref-card" key={item.id}>
                      <img className="ref-thumb" src={item.url} alt={`Image ${index + 1}`} />
                      <span className="ref-badge">Image {index + 1}</span>
                      <div className="ref-controls">
                        <button
                          type="button"
                          className="ref-btn"
                          onClick={() => moveRefItem(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move Image ${index + 1} earlier`}
                          title="Move left"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          className="ref-btn"
                          onClick={() => moveRefItem(index, 1)}
                          disabled={index === refItems.length - 1}
                          aria-label={`Move Image ${index + 1} later`}
                          title="Move right"
                        >
                          →
                        </button>
                        <button
                          type="button"
                          className="ref-btn ref-remove"
                          onClick={() => removeRefItem(item.id)}
                          aria-label={`Remove Image ${index + 1}`}
                          title="Remove"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                  {refItems.length < MAX_REF_IMAGES && (
                    <button
                      className="ref-add-tile"
                      type="button"
                      onClick={() => multiFileInput.current?.click()}
                    >
                      <span>+</span>
                      <small>Image {refItems.length + 1}</small>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="field-label-row">
            <label className="field-label" htmlFor="prompt">Your prompt</label>
            {isVideoModel && (
              <button
                type="button"
                className="prompt-action-btn"
                onClick={() => runPromptEnhancement({ silentFallback: false })}
                disabled={busy || enhancingPrompt || !connected || (mode === "image-to-image" ? !file : !prompt.trim())}
                title="Inspect frame and rewrite into a grounded Wan 2.2 motion prompt via Gemini VLM"
              >
                {enhancingPrompt ? "Grounding motion…" : "✦ Ground motion (VLM)"}
              </button>
            )}
          </div>
          <textarea
            id="prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder={
              isVideoModel
                ? mode === "image-to-image"
                  ? "Describe motion & camera action (not what's already in the image)… e.g. 'The subject slowly turns toward the camera as a gentle breeze moves her hair, smooth slow push-in'"
                  : "Describe the scene, subject motion, and camera movement…"
                : mode === "text-to-image"
                  ? "Describe the image you want to create…"
                  : mode === "multi-reference"
                    ? "Refer to Image 1, Image 2, Image 3… e.g. 'Studio photo of the model from Image 1 wearing the top from Image 2 and skirt from Image 3, keeping exact face and pose from Image 1'"
                    : "Describe how you want to change the image…"
            }
            rows={5}
            maxLength={4000}
          />

          <details className="settings">
            <summary>
              <span>Generation settings</span>
              <span className="settings-summary">{settingsSummaryText}</span>
            </summary>
            <div className="settings-grid">
              <label className="full-span">
                Negative prompt
                <input
                  type="text"
                  value={negativePrompt}
                  onChange={(event) => setNegativePrompt(event.target.value)}
                  placeholder={
                    isVideoModel
                      ? "Defaults to: blurry, distorted limbs, morphing face, static frame, artifacts"
                      : selectedModel === "flux-1-uncensored"
                        ? "Optional · leave blank for fastest single-pass FLUX generation"
                        : "Optional · e.g. blurred lace, changed face, altered pose, low quality"
                  }
                  maxLength={1000}
                />
              </label>

              {isVideoModel ? (
                <>
                  <label>Resolution tier
                    <select name="videoTier" value={settings.videoTier} onChange={updateSetting}>
                      <option value="480p">480p · Fast (preserves aspect)</option>
                      <option value="720p">720p HD · Sharp (L4/A100)</option>
                    </select>
                  </label>
                  <label>Clip length ({settings.interpolate2x ? "16 → 32 fps" : "16 fps"})
                    <select name="numFrames" value={settings.numFrames} onChange={updateSetting}>
                      {VIDEO_FRAME_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="full-span">Flow shift (scheduler)
                    <select name="flowShift" value={settings.flowShift} onChange={updateSetting}>
                      <option value={0}>Auto (3.0 @ 480p · 5.0 @ 720p)</option>
                      <option value={3}>3.0 · Smooth 480p</option>
                      <option value={5}>5.0 · Crisp 720p</option>
                      <option value={7}>7.0 · High dynamic motion</option>
                    </select>
                  </label>
                  <label className="full-span checkbox-row">
                    <input
                      type="checkbox"
                      name="interpolate2x"
                      checked={settings.interpolate2x}
                      onChange={updateSetting}
                    />
                    <span>Smooth 32 fps playback (2× GPU optical-flow pass)</span>
                  </label>
                  <label className="full-span checkbox-row">
                    <input
                      type="checkbox"
                      checked={autoEnhancePrompt}
                      onChange={(event) => setAutoEnhancePrompt(event.target.checked)}
                    />
                    <span>Auto-ground prompt with Gemini VLM before generating</span>
                  </label>
                  <label className="full-span">
                    Gemini API key (Layer 1 VLM)
                    <input
                      type="password"
                      autoComplete="new-password"
                      data-1p-ignore="true"
                      value={geminiKey}
                      onChange={(event) => setGeminiKey(event.target.value)}
                      placeholder={
                        serverHasGeminiKey
                          ? "Loaded from Colab Secrets ✓ (optional override)"
                          : "Paste Gemini API key (or set GEMINI_API_KEY in Colab Secrets)"
                      }
                      maxLength={256}
                    />
                  </label>
                </>
              ) : (
                <>
                  {mode === "multi-reference" && (
                    <label className="full-span checkbox-row">
                      <input
                        type="checkbox"
                        name="lockAspect"
                        checked={settings.lockAspect}
                        onChange={updateSetting}
                      />
                      <span>Lock output aspect ratio to Image 1 (×32)</span>
                    </label>
                  )}

                  {(mode === "text-to-image" || (mode === "multi-reference" && !settings.lockAspect)) && (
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
                </>
              )}

              <label>Steps
                <input name="steps" type="number" min="1" max="60" value={settings.steps} onChange={updateSetting} />
              </label>
              <label>Guidance
                <input name="guidance" type="number" min="1" max="10" step="0.5" value={settings.guidance} onChange={updateSetting} />
              </label>

              {currentModelConfig.hasLora && (
                <label>LoRA strength
                  <input name="loraWeight" type="number" min="0" max="1.5" step="0.05" value={settings.loraWeight} onChange={updateSetting} />
                </label>
              )}

              {selectedModel === "flux-1-uncensored" && mode === "image-to-image" && (
                <label>Denoise strength
                  <input name="strength" type="number" min="0.1" max="1" step="0.05" value={settings.strength} onChange={updateSetting} />
                </label>
              )}

              <label className={(!currentModelConfig.hasLora || (selectedModel === "flux-1-uncensored" && mode === "image-to-image")) ? "full-span" : ""}>
                Seed
                <input name="seed" type="number" min="0" max="4294967295" value={settings.seed} onChange={updateSetting} />
              </label>
            </div>
          </details>

          {generationError && <p className="inline-error">{generationError}</p>}
          <button
            className={`button button-generate ${busy ? "is-generating" : ""}`}
            type="submit"
            disabled={busy || !connected}
            aria-busy={busy}
          >
            {isSwitchingModel ? (
              <>
                <span className="generate-progress-fill is-indeterminate" style={{ width: "100%" }} />
                <span className="generate-progress-label">
                  {switchStage || "Switching model on Colab GPU…"}
                </span>
              </>
            ) : generating ? (
              <>
                <span
                  className={`generate-progress-fill ${progress.step === 0 ? "is-indeterminate" : ""}`}
                  style={{ width: `${progress.step === 0 ? 100 : Math.max(4, progress.percent)}%` }}
                />
                <span className="generate-progress-label">
                  {progress.stage === "grounding_vlm"
                    ? "Grounding motion (VLM)…"
                    : progress.stage === "loading_model"
                      ? "Loading Wan 2.2 expert…"
                      : progress.stage === "interpolating"
                        ? "Smoothing 32 fps · 98%"
                        : progress.stage === "encoding_video"
                          ? "Encoding MP4 · 100%"
                          : progress.stage === "downloading"
                            ? "Receiving file…"
                            : progress.stage === "decoding" || progress.percent >= 100
                              ? "Finalizing · 100%"
                              : progress.step > 0 && progress.stage === "denoising_high"
                                ? `Motion expert · ${progress.percent}% (${progress.step}/${progress.total})`
                                : progress.step > 0 && progress.stage === "denoising_low"
                                  ? `Detail expert · ${progress.percent}% (${progress.step}/${progress.total})`
                                  : progress.step > 0
                                    ? `Generating · ${progress.percent}% (${progress.step}/${progress.total})`
                                    : progress.stage === "queued"
                                      ? "Waiting in queue…"
                                      : "Preparing prompt · 0%"}
                </span>
              </>
            ) : (
              <>{isVideoModel ? "Generate video" : "Generate image"} <span className="button-arrow">↗</span></>
            )}
          </button>
        </form>

        <section className={`result-panel ${resultUrl ? "has-result" : ""}`} aria-live="polite">
          {resultUrl ? (
            <>
              <div className="result-heading">
                <div>
                  <span className="kicker">YOUR CREATION</span>
                  <h2>{resultMediaType === "video" ? "Ready to play" : "Ready to view"}</h2>
                </div>
                <div className="result-actions">
                  {resultMediaType === "image" && (
                    <button
                      type="button"
                      className="secondary-action-btn"
                      onClick={sendResultToVideo}
                      disabled={busy}
                      title="Send generated keyframe to Wan 2.2 Image-to-Video"
                    >
                      Animate ↗
                    </button>
                  )}
                  {resultMediaType === "video" && (
                    <button
                      type="button"
                      className="secondary-action-btn"
                      onClick={extendVideoClip}
                      disabled={busy}
                      title="Extract final frame as new Wan 2.2 starting keyframe to continue this shot"
                    >
                      Extend clip ↗
                    </button>
                  )}
                  <a
                    className="download-button"
                    href={resultUrl}
                    download={resultMediaType === "video" ? "im2im-video.mp4" : "im2im-result.png"}
                    aria-label={`Download generated ${resultMediaType}`}
                  >
                    ↓
                  </a>
                </div>
              </div>
              {resultMediaType === "video" ? (
                <video
                  className="result-video"
                  src={resultUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                />
              ) : (
                <img className="result-image" src={resultUrl} alt="Generated result" />
              )}
            </>
          ) : (
            <div className="empty-result">
              <div className="empty-art">
                <span className="empty-sun" />
                <span className="empty-mountain mountain-back" />
                <span className="empty-mountain mountain-front" />
              </div>
              <h2>Your canvas is waiting</h2>
              <p>Your generated {isVideoModel ? "video" : "image"} will appear here.</p>
            </div>
          )}
        </section>
      </div>

      <footer>
        <span>Im2Im Studio</span>
        <span>Qwen 2.1 · FLUX.1 · Wan 2.2 Video</span>
      </footer>
    </main>
  );
}

export default App;
