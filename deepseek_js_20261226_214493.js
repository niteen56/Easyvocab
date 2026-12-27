(() => {
  if (window.__lexiloomInjected) return;
  window.__lexiloomInjected = true;

  let host = null;
  let root = null;
  let card = null;
  let els = {};
  let current = {};
  let requestId = 0;

  const STYLE = `
    :host { all: initial; }
    #ll-card {
      width: 340px;
      max-width: calc(100vw - 24px);
      background: #ffffff;
      color: #172026;
      border: 1px solid #d9e1e8;
      border-radius: 14px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, .18);
      font: 14px/1.45 system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      padding: 14px;
      box-sizing: border-box;
    }
    .ll-head { display:flex; align-items:center; gap:8px; }
    .ll-word { font-size:18px; font-weight:700; }
    .ll-phon { color:#52606d; font-size:12px; }
    .ll-actions { margin-left:auto; display:flex; gap:6px; }
    button {
      border:1px solid #cfd8e3; background:#f8fafc; color:#172026;
      border-radius:8px; padding:5px 8px; cursor:pointer; font:inherit;
    }
    button:hover { background:#eef3f8; }
    .ll-hindi { margin-top:10px; font-size:16px; font-weight:600; color:#0f5132; }
    .ll-pos { color:#52606d; font-size:12px; margin-top:2px; }
    .ll-en { margin-top:8px; }
    .ll-context { margin-top:8px; color:#34495e; font-size:12px; background:#f4f7fa; padding:8px; border-radius:8px; }
    textarea {
      width:100%; min-height:52px; margin-top:10px; box-sizing:border-box;
      border:1px solid #cfd8e3; border-radius:8px; padding:8px; font:inherit;
      resize:vertical;
    }
    .ll-foot { display:flex; align-items:center; gap:8px; margin-top:10px; }
    .ll-status { color:#52606d; font-size:12px; }
    [hidden] { display:none !important; }
  `;

  function ensureCard() {
    if (host) return;

    host = document.createElement("div");
    host.id = "lexiloom-root";
    host.style.position = "fixed";
    host.style.zIndex = "2147483647";
    host.style.left = "16px";
    host.style.top = "16px";
    document.documentElement.appendChild(host);

    root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>${STYLE}</style>
      <div id="ll-card" hidden>
        <div class="ll-head">
          <div class="ll-word" id="ll-word"></div>
          <div class="ll-phon" id="ll-phon"></div>
          <div class="ll-actions">
            <button id="ll-speak" title="Pronounce">🔊</button>
            <button id="ll-close" title="Close">×</button>
          </div>
        </div>
        <div class="ll-hindi" id="ll-hindi"></div>
        <div class="ll-pos" id="ll-pos"></div>
        <div class="ll-en" id="ll-en"></div>
        <div class="ll-context" id="ll-context"></div>
        <textarea id="ll-note" placeholder="Personal note (optional)"></textarea>
        <div class="ll-foot">
          <button id="ll-save">Save to Vault</button>
          <span class="ll-status" id="ll-status"></span>
        </div>
      </div>
    `;

    card = root.querySelector("#ll-card");
    els = {
      word: root.querySelector("#ll-word"),
      phon: root.querySelector("#ll-phon"),
      hindi: root.querySelector("#ll-hindi"),
      pos: root.querySelector("#ll-pos"),
      en: root.querySelector("#ll-en"),
      context: root.querySelector("#ll-context"),
      note: root.querySelector("#ll-note"),
      status: root.querySelector("#ll-status"),
      speak: root.querySelector("#ll-speak"),
      close: root.querySelector("#ll-close"),
      save: root.querySelector("#ll-save")
    };

    els.close.addEventListener("click", () => {
      card.hidden = true;
    });

    els.speak.addEventListener("click", () => {
      if (!("speechSynthesis" in window)) {
        els.status.textContent = "Audio unavailable in this browser.";
        return;
      }
      speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(current.word || "");
      utterance.lang = "en-US";
      speechSynthesis.speak(utterance);
    });

    els.save.addEventListener("click", async () => {
      if (!current.word) return;
      els.status.textContent = "Saving…";
      try {
        const res = await sendMessage({
          type: "LEXILOOM_SAVE",
          item: {
            word: current.word,
            hindi: current.hindi || "",
            contextMeaning: current.contextMeaning || current.context || "",
            sentence: current.sentence || "",
            pronunciation: current.pronunciation || "",
            phonetic: current.phonetic || "",
            sourceUrl: location.href,
            sourceTitle: document.title,
            note: els.note.value.trim()
          }
        });
        els.status.textContent = res?.ok
          ? `Saved. Vault has ${res.count} word(s).`
          : `Save failed: ${res?.error || "unknown error"}`;
      } catch (err) {
        els.status.textContent = `Save failed: ${err.message}`;
      }
    });
  }

  function sendMessage(msg) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(res);
      });
    });
  }

  function positionCard(rect) {
    const margin = 8;
    const cardWidth = 340;
    const cardHeightGuess = 360;
    const left = Math.max(
      margin,
      Math.min(rect.left, window.innerWidth - cardWidth - margin)
    );
    const top = Math.max(
      margin,
      Math.min(rect.bottom + 8, window.innerHeight - cardHeightGuess)
    );
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
  }

  function renderResult(data) {
    els.word.textContent = data.word || current.word || "";
    els.phon.textContent = [data.pronunciation, data.phonetic]
      .filter(Boolean)
      .join(" · ");
    els.hindi.textContent = data.hindi || "No Hindi meaning returned.";
    els.pos.textContent = data.pos ? `Part of speech: ${data.pos}` : "";
    els.en.textContent = data.english || "";
    els.context.textContent =
      data.contextMeaning || data.context || current.sentence || "";
    els.status.textContent =
      data.source === "demo"
        ? "Demo mode. Connect the backend for real AI meaning."
        : data.warning || "";
  }

  function showCard(word, sentence, rect) {
    ensureCard();
    const id = ++requestId;
    current = { word, sentence };

    els.word.textContent = word;
    els.phon.textContent = "Loading…";
    els.hindi.textContent = "Looking up contextual meaning…";
    els.pos.textContent = "";
    els.en.textContent = "";
    els.context.textContent = sentence || "";
    els.note.value = "";
    els.status.textContent = "";
    card.hidden = false;
    positionCard(rect || { left: 16, bottom: 60 });

    sendMessage({ type: "LEXILOOM_EXPLAIN", word, sentence })
      .then((res) => {
        if (id !== requestId) return;
        if (res?.error) {
          els.hindi.textContent = "Could not explain this word.";
          els.status.textContent = res.error;
          return;
        }
        current = { ...current, ...res };
        renderResult(res);
      })
      .catch((err) => {
        if (id !== requestId) return;
        els.hindi.textContent = "Lookup failed.";
        els.status.textContent = err.message;
      });
  }

  function isEditable(el) {
    return (
      el &&
      (el.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ""))
    );
  }

  function wordFromSelection() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const text = sel.toString().trim();
    if (!text || text.length > 40) return null;
    const match = text.match(/[A-Za-z][A-Za-z'’-]*/);
    if (!match) return null;
    return {
      word: match[0].replace(/’/g, "'"),
      range: sel.getRangeAt(0)
    };
  }

  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function getSentence(node, word) {
    const el = node?.nodeType === 3 ? node.parentElement : node;
    const block =
      el?.closest?.("p,li,article,section,div,td,th,h1,h2,h3,h4,h5,h6") ||
      document.body;
    const text = (block?.innerText || "").replace(/\s+/g, " ").trim();
    if (!text) return "";

    const re = new RegExp(`\\b${escapeRegExp(word)}\\b`, "i");
    const match = re.exec(text);
    if (!match) return text.slice(0, 240);

    const start = Math.max(0, text.lastIndexOf(".", match.index - 1) + 1);
    let end = text.indexOf(".", match.index);
    end = end < 0 ? Math.min(text.length, match.index + 240) : end + 1;
    return text.slice(start, end).trim().slice(0, 400);
  }

  document.addEventListener("mouseup", (event) => {
    if (isEditable(event.target)) return;
    setTimeout(() => {
      const s = wordFromSelection();
      if (!s) return;
      const sentence = getSentence(s.range.startContainer, s.word);
      showCard(s.word, sentence, s.range.getBoundingClientRect());
    }, 10);
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== "LEXILOOM_EXPLAIN_SELECTION") return;
    const s = wordFromSelection();
    const fallbackWord = String(msg.text || "").trim().match(/[A-Za-z][A-Za-z'’-]*/)?.[0];
    const word = s?.word || fallbackWord;
    if (!word) return;
    const range = s?.range;
    const sentence = range
      ? getSentence(range.startContainer, word)
      : String(msg.text || "");
    showCard(word, sentence, range?.getBoundingClientRect());
  });
})();