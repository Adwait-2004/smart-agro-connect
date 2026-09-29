#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const publicDir = path.join(root, "public");
const frontendJsFiles = ["api.js", "dashboard.js", "main.js", "validation.js"];
const backendSrcDir = path.join(root, "backend", "src");
const htmlFiles = safeListDir(publicDir, (name) => name.endsWith(".html"));

function safeListDir(dir, filterFn) {
  try {
    return fs.readdirSync(dir).filter(filterFn);
  } catch (_error) {
    return [];
  }
}

function collectJsFilesRecursive(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile() && entry.name.endsWith(".js")) {
        out.push(full);
      }
    }
  }
  return out;
}

function nodeCheck(filePath) {
  const res = spawnSync(process.execPath, ["--check", filePath], {
    cwd: root,
    encoding: "utf8"
  });
  return {
    ok: res.status === 0,
    stderr: (res.stderr || "").trim()
  };
}

function validateHtmlLocalRefs(filePath) {
  const content = fs.readFileSync(filePath, "utf8");
  const issues = [];
  const refRegex = /(?:src|href)=["']([^"'#?]+)["']/gi;
  let match;
  while ((match = refRegex.exec(content)) !== null) {
    const ref = String(match[1] || "").trim();
    if (!ref) continue;
    if (/^(https?:|mailto:|tel:|javascript:)/i.test(ref)) continue;
    const fullPath = path.resolve(publicDir, ref);
    if (!fs.existsSync(fullPath)) {
      issues.push(`missing reference "${ref}"`);
    }
  }
  return issues;
}

function checkFrontendApiUsage() {
  const content = fs.readFileSync(path.join(publicDir, "api.js"), "utf8");
  const apiObjectMatch = content.match(/const\s+api\s*=\s*\{([\s\S]*?)\n\};/m);
  if (!apiObjectMatch) {
    return { methods: [], unused: [] };
  }
  const apiObjectBody = apiObjectMatch[1];
  const methodRegex = /^\s*([a-zA-Z0-9_]+)\s*\(/gm;
  const methods = [];
  let m;
  while ((m = methodRegex.exec(apiObjectBody)) !== null) {
    const name = m[1];
    if (name && name !== "apiRequest") methods.push(name);
  }

  const jsFiles = safeListDir(publicDir, (n) => n.endsWith(".js") && n !== "api.js");
  const allJsContent = jsFiles
    .map((f) => fs.readFileSync(path.join(publicDir, f), "utf8"))
    .join("\n");
  const allHtmlContent = htmlFiles
    .map((f) => fs.readFileSync(path.join(publicDir, f), "utf8"))
    .join("\n");
  const usageCorpus = `${allJsContent}\n${allHtmlContent}`;

  const unused = methods.filter((name) => !new RegExp(`\\bapi\\.${name}\\s*\\(`).test(usageCorpus));
  return { methods, unused };
}

function run() {
  const errors = [];
  const warnings = [];

  console.log("Running Smart Agro integrity checks...");

  for (const file of frontendJsFiles) {
    const full = path.join(publicDir, file);
    if (!fs.existsSync(full)) {
      errors.push(`frontend JS missing: ${file}`);
      continue;
    }
    const result = nodeCheck(full);
    if (!result.ok) errors.push(`frontend JS syntax error in ${file}\n${result.stderr}`);
  }

  for (const file of collectJsFilesRecursive(backendSrcDir)) {
    const result = nodeCheck(file);
    if (!result.ok) {
      errors.push(`backend JS syntax error in ${path.relative(root, file)}\n${result.stderr}`);
    }
  }

  for (const file of htmlFiles) {
    const full = path.join(publicDir, file);
    const issues = validateHtmlLocalRefs(full);
    for (const issue of issues) {
      errors.push(`${file}: ${issue}`);
    }
  }

  if (fs.existsSync(path.join(publicDir, "api.js"))) {
    const apiUsage = checkFrontendApiUsage();
    if (apiUsage.unused.length > 0) {
      warnings.push(`Unused api.js methods: ${apiUsage.unused.join(", ")}`);
    }
  }

  if (errors.length > 0) {
    console.error("\nIntegrity check failed:");
    for (const err of errors) console.error(`- ${err}`);
    if (warnings.length > 0) {
      console.warn("\nWarnings:");
      for (const w of warnings) console.warn(`- ${w}`);
    }
    process.exit(1);
  }

  console.log("All syntax and file reference checks passed.");
  if (warnings.length > 0) {
    console.warn("\nWarnings:");
    for (const w of warnings) console.warn(`- ${w}`);
  }
}

run();
