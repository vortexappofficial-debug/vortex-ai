/* eslint-env node */
/* global process, Buffer */

// ============================================================
//   🌪️  VORTEX AI ULTIMATE - PRODUCTION READY (FULLY FIXED)
//   Features: Multi-AI | Memory | Voice | Web Search | Plugins
// ============================================================

const { GoogleGenAI } = require('@google/genai');
const { createClient } = require('@supabase/supabase-js');
const { exec } = require('child_process');
const readline = require('readline');
const chalk = require('chalk');
const ora = require('ora');
const fs = require('fs');
const path = require('path');
const https = require('https');

// ─────────────────────────────────────────
//  CONFIG & KEYS
// ─────────────────────────────────────────
const CONFIG = {
  supabaseUrl:  process.env.SUPABASE_URL  || "https://kzmjidcccmndforhdqcr.supabase.co",
  supabaseKey:  process.env.SUPABASE_KEY  || "sb_publishable_W69jUt9sjAJ8k8O0Ebe6HA_Smj0TGzV",
  geminiKey:    process.env.GEMINI_API_KEY || null,
  groqKey:      process.env.GROQ_API_KEY   || null,
  keyFile:      '.vortex_keys.json',
  memoryFile:   '.vortex_memory.json',
  maxMemory:    20,
  maxSummary:   5,
};

const supabase = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey);

// ─────────────────────────────────────────
//  STATE
// ─────────────────────────────────────────
let ai               = null;
let geminiChat       = null;
let currentUser      = null;
let currentSessionId = null;
let currentPersona   = "default";
let currentAIEngine  = "gemini";
let chatHistory      = [];
let longMemory       = { facts: [], summary: "", totalChats: 0 };
let pluginsEnabled   = { webSearch: false, codeRunner: false };

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise(r => rl.question(q, r));

const personas = {
  default:    "ඔයා Vortex AI. කෙටි, පැහැදිලි සහ මිත්‍රශීලී සිංහල/ඉංග්‍රීසි mixed පිළිතුරු දෙන්න.",
  tech:       "ඔයා senior software engineer කෙනෙක්. Code සහ tech ගැටළු විශේෂඥ ලෙස විසඳන්න.",
  motivation: "ඔයා life coach keneek. User va inspire karamin positive energy dhenna.",
  ghost:      "Ghost Mode: ඉතාමත් රහසිගත. DB save නෑ. Ultra short replies only.",
  creative:   "ඔයා creative director කෙනෙක්. Ideas, stories, art, innovation ගැන විශේෂඥ.",
  analyst:    "ඔයා data analyst කෙනෙක්. Numbers, trends, business insights දෙන්න.",
};

function displayBanner() {
  console.clear();
  console.log(chalk.bold.magenta(
    " __   __ ___  ____  ____  ____  _  _    __    ____ \n" +
    " \\\\ \\\\ / // _ \\\\|  _ \\\\|_  _||  __|| || |   /  \\\\  |_ _|\n" +
    "  \\\\ V /| | | | |_) | || | | _|  \\\\  /   / /\\\\ \\\\  | |\n" +
    "   \\\\_/ |_| |_||____/ |_|  |____|  ||   /_/  \\\\_\\\\|___|\n" +
    "                               ULTIMATE EDITION v3.0"
  ));
  console.log(chalk.bold.cyan("  🌪️  Multi-AI | Long Memory | Voice | Web Search | Plugins  🌪️"));
  console.log(chalk.gray("═══════════════════════════════════════════════════════════\n"));
}

async function loadKeys() {
  if (fs.existsSync(CONFIG.keyFile)) {
    try {
      const saved = JSON.parse(fs.readFileSync(CONFIG.keyFile, 'utf-8'));
      CONFIG.geminiKey = CONFIG.geminiKey || saved.gemini || null;
      CONFIG.groqKey   = CONFIG.groqKey   || saved.groq   || null;
    } catch {
      // Quietly ignore parsing errors of corrupt keyFile
    }
  }
}

async function saveKeys() {
  try {
    fs.writeFileSync(CONFIG.keyFile, JSON.stringify({ gemini: CONFIG.geminiKey, groq: CONFIG.groqKey }, null, 2));
  } catch {
    // Quietly ignore save errors
  }
}

async function initAI() {
  await loadKeys();

  if (!CONFIG.geminiKey) {
    console.log(chalk.yellow("\n🔑 Gemini API Key නොමැත!"));
    CONFIG.geminiKey = (await ask(chalk.cyan("👉 Gemini Key (Enter ගැහුවොත් skip): "))).trim() || null;
  }
  if (!CONFIG.groqKey) {
    console.log(chalk.yellow("🔑 Groq API Key නොමැත! (groq.com ගිහින් free ගන්න)"));
    CONFIG.groqKey = (await ask(chalk.cyan("👉 Groq Key (Enter ගැහුවොත් skip): "))).trim() || null;
  }

  await saveKeys();

  if (CONFIG.geminiKey) {
    ai = new GoogleGenAI({ apiKey: CONFIG.geminiKey });
    currentAIEngine = "gemini";
    console.log(chalk.green("✅ Gemini AI connected!"));
  }
  if (CONFIG.groqKey) {
    if (!CONFIG.geminiKey) currentAIEngine = "groq";
    console.log(chalk.green("✅ Groq AI connected!"));
  }
  if (!CONFIG.geminiKey && !CONFIG.groqKey) {
    console.log(chalk.red("❌ AI Key එකක් නොමැතිව ඇප් එක run කළ නොහැක!"));
    process.exit(1);
  }
}

function loadMemory(userId) {
  if (!fs.existsSync(CONFIG.memoryFile)) return { facts: [], summary: "", totalChats: 0 };
  try {
    const all = JSON.parse(fs.readFileSync(CONFIG.memoryFile, 'utf-8'));
    return all[userId] || { facts: [], summary: "", totalChats: 0 };
  } catch {
    return { facts: [], summary: "", totalChats: 0 };
  }
}

function saveMemory(userId, mem) {
  let all = {};
  if (fs.existsSync(CONFIG.memoryFile)) {
    try { 
      all = JSON.parse(fs.readFileSync(CONFIG.memoryFile, 'utf-8')); 
    } catch {
      // Prevent crash on parsing
    }
  }
  all[userId] = mem;
  try {
    fs.writeFileSync(CONFIG.memoryFile, JSON.stringify(all, null, 2));
  } catch {
    // Ignore write errors
  }
}

function buildMemoryContext() {
  if (!longMemory.summary && (!longMemory.facts || longMemory.facts.length === 0)) return "";
  let ctx = "\n\n[LONG TERM MEMORY]\n";
  if (longMemory.summary) ctx += `Previous sessions summary: ${longMemory.summary}\n`;
  if (longMemory.facts && longMemory.facts.length > 0) ctx += `Known facts about user: ${longMemory.facts.join(", ")}\n`;
  ctx += "[END MEMORY]\n\n";
  return ctx;
}

async function callGroq(messages, systemPrompt) {
  const formattedMessages = [{ role: "system", content: systemPrompt }];
  
  if (messages && messages.length > 0) {
    messages.slice(-10).forEach(m => {
      formattedMessages.push({ role: "user", content: m.user });
      formattedMessages.push({ role: "assistant", content: m.ai });
    });
  }

  const body = JSON.stringify({
    model: "llama-3.1-8b-instant", 
    messages: formattedMessages,
    stream: false,
    max_tokens: 1024,
  });

  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: "api.groq.com",
      path: "/openai/v1/chat/completions",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${CONFIG.groqKey}`,
        "Content-Length": Buffer.byteLength(body),
      },
    }, (res) => {
      let data = "";
      res.on("data", c => { data += c; });
      res.on("end", () => {
        try {
          const parsed = JSON.parse(data);
          resolve(parsed.choices?.[0]?.message?.content || "Error: No response from Groq");
        } catch (e) { 
          reject(e); 
        }
      });
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

async function webSearch(query) {
  return new Promise((resolve) => {
    const encoded = encodeURIComponent(query);
    const options = {
      hostname: "api.duckduckgo.com",
      path: `/?q=${encoded}&format=json&no_html=1&skip_disambig=1`,
      method: "GET",
      headers: { "User-Agent": "VortexAI/3.0" },
    };
    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", c => { data += c; });
      res.on("end", () => {
        try {
          const json = JSON.parse(data);
          const results = [];
          if (json.AbstractText) results.push(json.AbstractText);
          (json.RelatedTopics || []).slice(0, 3).forEach(t => {
            if (t.Text) results.push(t.Text);
          });
          resolve(results.length > 0 ? results.join("\n") : "No instant answer results found.");
        } catch { 
          resolve("Search format error."); 
        }
      });
    });
    req.on("error", () => resolve("Search unavailable."));
    req.end();
  });
}

async function runCode(code) {
  const tmpFile = path.join(process.cwd(), `vortex_run_${Date.now()}.js`);
  fs.writeFileSync(tmpFile, code);
  return new Promise((resolve) => {
    exec(`node "${tmpFile}"`, { timeout: 5000 }, (err, stdout, stderr) => {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      if (err) resolve(`Error: ${stderr || err.message}`);
      else resolve(stdout || "(no console output)");
    });
  });
}

function fileToGenerativePart(filePath, mimeType) {
  return {
    inlineData: {
      data: Buffer.from(fs.readFileSync(filePath)).toString("base64"),
      mimeType,
    },
  };
}

async function extractMemoryFacts(text) {
  const facts = [];
  if (/my name is ([a-zA-Z\s]+)/i.test(text)) facts.push(`Name: ${text.match(/my name is ([a-zA-Z\s]+)/i)[1].trim()}`);
  if (/i am (\d+)/i.test(text)) facts.push(`Age: ${text.match(/i am (\d+)/i)[1]}`);
  if (/i (work|am) (at|a) ([a-zA-Z\s]+)/i.test(text)) facts.push(`Work: ${text.match(/i (work|am) (at|a) ([a-zA-Z\s]+)/i)[3].trim()}`);
  if (/i like ([a-zA-Z\s]+)/i.test(text)) facts.push(`Likes: ${text.match(/i like ([a-zA-Z\s]+)/i)[1].trim()}`);
  return facts;
}

async function exportChat() {
  if (chatHistory.length === 0 || currentPersona === "ghost") return;
  const save = await ask(chalk.yellow("\n💾 Chat export කරන්නද? (yes/no): "));
  if (!['yes','y'].includes(save.toLowerCase())) return;
  let md = `# 🌪️ Vortex AI Ultimate - Chat Export\n**Engine:** ${currentAIEngine.toUpperCase()} | **Mode:** ${currentPersona}\n\n`;
  chatHistory.forEach((c, i) => {
    md += `### [${i+1}] 🧠 You:\n${c.user}\n\n### ✨ Vortex:\n${c.ai}\n\n---\n\n`;
  });
  const fname = `vortex-${Date.now()}.md`;
  try {
    fs.writeFileSync(fname, md);
    console.log(chalk.green(`✅ Saved successfully: ${fname}`));
  } catch {
    console.error(chalk.red("❌ Export failed."));
  }
}

async function handleAuth() {
  console.log(chalk.cyan.bold("\n─── 🔐 Authentication ───"));
  console.log("1. Login\n2. Register\n3. Guest Mode (no save)");
  const choice = await ask("👉 ");

  if (choice === "3") {
    currentUser = { id: "guest_" + Date.now(), email: "guest@vortex.ai" };
    console.log(chalk.yellow("👤 Guest mode activated. Chat history won't be saved on DB."));
    return true;
  }

  const email    = await ask("📧 Email: ");
  const password = await ask("🔒 Password: ");

  try {
    if (choice === "1") {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) { console.error(chalk.red("❌ Login failed: " + error.message)); return false; }
      currentUser = data.user;
    } else if (choice === "2") {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) { console.error(chalk.red("❌ Register failed: " + error.message)); return false; }
      currentUser = data.user;
      console.log(chalk.green("✅ Account created successfully!"));
    } else {
      console.log(chalk.red("❌ Invalid choice. Exiting..."));
      return false;
    }
    return true;
  } catch {
    console.error(chalk.red("❌ Auth service unavailable."));
    return false;
  }
}

async function displayDashboard() {
  longMemory = loadMemory(currentUser.id);
  let sessionCount = 0;
  
  if (!currentUser.id.startsWith("guest")) {
    try {
      const { count } = await supabase.from('chat_sessions').select('*', { count: 'exact', head: true }).eq('user_id', currentUser.id);
      sessionCount = count || 0;
    } catch {
      // Supabase dynamic check safeguard
    }
  }

  console.log(chalk.magenta.bold("\n┌─────────────────────────────────────────────────────┐"));
  console.log(chalk.magenta.bold("│") + chalk.white.bold("  🌪️  VORTEX AI ULTIMATE DASHBOARD                    ") + chalk.magenta.bold("│"));
  console.log(chalk.magenta.bold("├─────────────────────────────────────────────────────┤"));
  console.log(chalk.magenta.bold("│") + chalk.cyan(`  👤 User    : ${currentUser.email.padEnd(38)}`) + chalk.magenta.bold("│"));
  console.log(chalk.magenta.bold("│") + chalk.cyan(`  🤖 Engine  : ${currentAIEngine.toUpperCase().padEnd(38)}`) + chalk.magenta.bold("│"));
  console.log(chalk.magenta.bold("│") + chalk.cyan(`  🎭 Persona : ${currentPersona.toUpperCase().padEnd(38)}`) + chalk.magenta.bold("│"));
  console.log(chalk.magenta.bold("│") + chalk.cyan(`  📁 Sessions: ${sessionCount.toString().padEnd(38)}`) + chalk.magenta.bold("│"));
  console.log(chalk.magenta.bold("│") + chalk.cyan(`  🧠 Memory  : ${(longMemory.totalChats||0)} past chats remembered`.padEnd(38)) + chalk.magenta.bold("│"));
  console.log(chalk.magenta.bold("└─────────────────────────────────────────────────────┘\n"));
  console.log(chalk.gray("Commands: /help | /switch | /persona | /memory | /search on|off | /code on|off | /summarize | exit\n"));
}

async function handleCommand(input) {
  const cmd = input.trim().toLowerCase();

  if (cmd === "/help") {
    console.log(chalk.yellow.bold("\n📖 COMMANDS:"));
    console.log(chalk.white(`
  /switch        - AI engine switch (Gemini ↔ Groq)
  /persona       - Persona change කරන්න
  /memory        - Long-term memory බලන්න
  /memory clear  - Memory clear කරන්න  
  /search on|off - Web search plugin on/off
  /code on|off   - Code runner plugin on/off
  /summarize     - Current chat summarize
  /stats         - Session stats
  /export        - Chat export
  exit           - Exit
    `));
    return true;
  }

  if (cmd === "/switch") {
    if (currentAIEngine === "gemini" && CONFIG.groqKey) {
      currentAIEngine = "groq";
      geminiChat = null; 
      console.log(chalk.green("🔄 Switched to Groq (Llama 3.1)!"));
    } else if (CONFIG.geminiKey) {
      currentAIEngine = "gemini";
      console.log(chalk.green("🔄 Switched to Gemini 2.5 Flash!"));
    } else {
      console.log(chalk.red("❌ Only one AI engine available or Keys missing."));
    }
    return true;
  }

  if (cmd === "/persona") {
    console.log(chalk.cyan("\nAvailable Personas: " + Object.keys(personas).join(" | ")));
    const p = await ask("👉 Persona: ");
    if (personas[p]) {
      currentPersona = p;
      geminiChat = null; 
      console.log(chalk.green(`✅ Persona changed to: ${p.toUpperCase()}`));
    } else {
      console.log(chalk.red("❌ Invalid persona name."));
    }
    return true;
  }

  if (cmd === "/memory") {
    console.log(chalk.yellow.bold("\n🧠 LONG-TERM MEMORY:"));
    console.log(chalk.white(JSON.stringify(longMemory, null, 2)));
    return true;
  }

  if (cmd === "/memory clear") {
    longMemory = { facts: [], summary: "", totalChats: 0 };
    saveMemory(currentUser.id, longMemory);
    geminiChat = null; 
    console.log(chalk.green("✅ Memory cleared successfully!"));
    return true;
  }

  if (cmd.startsWith("/search")) {
    pluginsEnabled.webSearch = cmd.includes("on");
    console.log(chalk.green(`🔍 Web search plugin: ${pluginsEnabled.webSearch ? "ON" : "OFF"}`));
    return true;
  }

  if (cmd.startsWith("/code")) {
    pluginsEnabled.codeRunner = cmd.includes("on");
    console.log(chalk.green(`💻 Code runner plugin: ${pluginsEnabled.codeRunner ? "ON" : "OFF"}`));
    return true;
  }

  if (cmd === "/stats") {
    console.log(chalk.yellow.bold("\n📊 SESSION STATS:"));
    console.log(chalk.white(`Current Messages: ${chatHistory.length} | Engine: ${currentAIEngine.toUpperCase()} | Persona: ${currentPersona.toUpperCase()}`));
    return true;
  }

  if (cmd === "/export") {
    await exportChat();
    return true;
  }

  if (cmd === "/summarize") {
    if (chatHistory.length === 0) {
      console.log(chalk.yellow("🤷 සාරාංශ කරන්න කිසිදු පණිවිඩයක් නැත.")); return true;
    }
    const spinner = ora({ text: chalk.magenta("Summarizing current chat..."), spinner: "dots" }).start();
    try {
      const convText = chatHistory.map(c => `User: ${c.user}\nAI: ${c.ai}`).join("\n\n");
      let summary = "";
      if (currentAIEngine === "gemini" && ai) {
        const res = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: `Summarize this conversation in 3 key points in easy-to-understand Sinhala:\n\n${convText}`
        });
        summary = res.text;
      } else if (CONFIG.groqKey) {
        summary = await callGroq([], `Summarize this conversation in 3 key points in easy-to-understand Sinhala:\n\n${convText}`);
      }
      spinner.stop();
      console.log(chalk.yellow.bold("\n📝 SUMMARY:"));
      console.log(chalk.white(summary));

      longMemory.summary = summary;
      saveMemory(currentUser.id, longMemory);
      geminiChat = null; 
    } catch {
      spinner.fail(chalk.red("❌ Summarize process failed!"));
    }
    return true;
  }

  return false;
}

async function startChat() {
  if (!currentUser.id.startsWith("guest")) {
    try {
      const { data } = await supabase.from('chat_sessions').insert([{ user_id: currentUser.id }]).select().single();
      if (data) currentSessionId = data.id;
    } catch {
      // Supabase dynamic check safeguard
    }
  }

  console.log(chalk.cyan.bold("\n💬 Vortex AI Ultimate සමඟ සංවාදය ආරම්භ විය!"));
  console.log(chalk.gray("💡 Text, audio file path, හෝ /help ටයිප් කරන්න.\n"));

  while (true) {
    const userInput = await ask(chalk.green.bold("🧠 You: "));

    if (!userInput.trim()) continue;

    if (userInput.toLowerCase() === "exit") {
      await exportChat();

      if (chatHistory.length > 0) {
        const newFacts = [];
        for (const c of chatHistory) {
          if (c.user && !c.user.startsWith("[Audio:")) {
            const facts = await extractMemoryFacts(c.user);
            newFacts.push(...facts);
          }
        }
        if (!longMemory.facts) longMemory.facts = [];
        longMemory.facts = [...new Set([...longMemory.facts, ...newFacts])].slice(-20);
        longMemory.totalChats = (longMemory.totalChats || 0) + chatHistory.length;
        saveMemory(currentUser.id, longMemory);
      }

      console.log(chalk.magenta.bold("\n👋 Vortex AI - See you soon! 🌪️\n"));
      rl.close();
      break;
    }

    if (userInput.startsWith("/")) {
      await handleCommand(userInput);
      continue;
    }

    const spinner = ora({ text: chalk.magenta(`${currentAIEngine.toUpperCase()} හිතනවා...`), spinner: "dots" }).start();

    try {
      let messageContent = userInput;
      let isAudio = false;
      let searchContext = "";
      let codeOutput = "";
      let finalPrompt = userInput;

      if (pluginsEnabled.webSearch) {
        spinner.text = chalk.blue("🔍 Searching web via DuckDuckGo...");
        searchContext = await webSearch(userInput);
      }

      const codeMatch = userInput.match(/```(?:javascript|js|node)\n([\s\S]+?)```/);
      if (pluginsEnabled.codeRunner && codeMatch) {
        spinner.text = chalk.blue("💻 Running code sandbox...");
        codeOutput = await runCode(codeMatch[1]);
      }

      if (searchContext) finalPrompt += `\n\n[Web Search Results]:\n${searchContext}`;
      if (codeOutput)    finalPrompt += `\n\n[Code Output]:\n${codeOutput}`;

      if (userInput.length < 260 && (userInput.endsWith('.mp3') || userInput.endsWith('.wav')) && fs.existsSync(userInput)) {
        spinner.text = chalk.magenta("🎤 Audio processing with Multimodal API...");
        const mimeType = userInput.endsWith('.mp3') ? 'audio/mp3' : 'audio/wav';
        messageContent = [
          fileToGenerativePart(userInput, mimeType),
          { text: "Audio file eke athulath de wisthara karanna." }
        ];
        isAudio = true;
      }

      const startTime = Date.now();
      let aiAnswer = "";

      if (!geminiChat && ai && currentAIEngine === "gemini") {
        geminiChat = ai.chats.create({
          model: 'gemini-2.5-flash',
          config: { systemInstruction: personas[currentPersona] + buildMemoryContext() }
        });
      }

      if (currentAIEngine === "gemini" && ai) {
        const resultStream = await geminiChat.sendMessageStream({ message: isAudio ? messageContent : finalPrompt });

        spinner.stop();
        console.log(chalk.blue.bold(`\n✨ Vortex [GEMINI - ${currentPersona.toUpperCase()}]:`));
        for await (const chunk of resultStream) {
          const t = chunk.text || chunk.candidates?.[0]?.content?.parts?.[0]?.text || "";
          if (t) { 
            process.stdout.write(chalk.cyan(String(t))); 
            aiAnswer += t; 
          }
        }
        console.log(); 

      } else if (CONFIG.groqKey) {
        const systemPrompt = personas[currentPersona] + buildMemoryContext() +
          (searchContext ? `\n\nWeb search context: ${searchContext}` : "");
        
        aiAnswer = await callGroq(chatHistory, systemPrompt + `\n\nUser: ${finalPrompt}`);
        spinner.stop();
        console.log(chalk.blue.bold(`\n✨ Vortex [GROQ/LLAMA3 - ${currentPersona.toUpperCase()}]:`));
        console.log(chalk.cyan(aiAnswer));
      }

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
      console.log(chalk.gray(`─── ${elapsed}s | ${currentAIEngine.toUpperCase()} | ${currentPersona.toUpperCase()} | msgs: ${chatHistory.length + 1} ───\n`));

      if (codeOutput) {
        console.log(chalk.yellow.bold("💻 Executed Code Output:"));
        console.log(chalk.greenBright(codeOutput));
        console.log(chalk.gray("──────────────────────────────────────────\n"));
      }

      const entry = { user: isAudio ? `[Audio: ${userInput}]` : userInput, ai: aiAnswer };
      chatHistory.push(entry);
      if (chatHistory.length > CONFIG.maxMemory) chatHistory.shift();

      if (chatHistory.length % CONFIG.maxSummary === 0) {
        longMemory.totalChats = (longMemory.totalChats || 0) + CONFIG.maxSummary;
        saveMemory(currentUser.id, longMemory);
      }

      if (currentPersona !== "ghost" && currentSessionId && !currentUser.id.startsWith("guest")) {
        try {
          await supabase.from('chat_history').insert([{
            user_message: entry.user,
            ai_response:  entry.ai,
            session_id:   currentSessionId,
            ai_engine:    currentAIEngine,
            persona:      currentPersona,
          }]);
        } catch {
          // Quietly fallback
        }
      }

    } catch (error) {
      spinner.fail(chalk.red.bold("❌ Engine Routing Error!"));
      console.error(chalk.red(error.message));

      if (currentAIEngine === "gemini" && CONFIG.groqKey) {
        console.log(chalk.yellow("🔄 Fallback activated: Auto-switching to Groq Core..."));
        currentAIEngine = "groq";
        geminiChat = null;
      } else if (currentAIEngine === "groq" && CONFIG.geminiKey) {
        console.log(chalk.yellow("🔄 Fallback activated: Auto-switching to Gemini Core..."));
        currentAIEngine = "gemini";
      }
    }
  }
}

async function main() {
  displayBanner();
  await initAI();
  const ok = await handleAuth();
  if (!ok) { rl.close(); return; }
  displayBanner();
  await displayDashboard();
  await startChat();
}

main();