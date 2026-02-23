require("dotenv").config();
const express = require("express");
const { Webhooks } = require("@octokit/webhooks");
const { Octokit } = require("@octokit/rest");
const Anthropic = require("@anthropic-ai/sdk");
const jwt = require("jsonwebtoken");

const app = express();
const PORT = process.env.PORT || 3000;

const webhooks = new Webhooks({
  secret: process.env.GITHUB_WEBHOOK_SECRET,
});

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// ─── GitHub App Auth ──────────────────────────────────────────────────────────

function getAppJWT() {
  const privateKey = process.env.GITHUB_PRIVATE_KEY.replace(/\\n/g, "\n");
  return jwt.sign({ iss: process.env.GITHUB_APP_ID }, privateKey, {
    algorithm: "RS256",
    expiresIn: "10m",
  });
}

async function getInstallationToken(installationId) {
  const appOctokit = new Octokit({ auth: getAppJWT() });
  const { data } = await appOctokit.rest.apps.createInstallationAccessToken({
    installation_id: installationId,
  });
  return data.token;
}

// ─── Claude Code Review ───────────────────────────────────────────────────────

async function getFilesChanged(octokit, owner, repo, pullNumber) {
  const { data: files } = await octokit.rest.pulls.listFiles({
    owner,
    repo,
    pull_number: pullNumber,
    per_page: 30, // limit to avoid huge payloads
  });

  return files
    .filter((f) => f.status !== "removed" && f.patch)
    .map((f) => `### ${f.filename} (${f.status})\n\`\`\`diff\n${f.patch}\n\`\`\``)
    .join("\n\n");
}

async function runClaudeReview(diff, prTitle, prBody) {
  const prompt = `Sei un senior engineer che fa code review. Analizza il seguente diff di una Pull Request e fornisci una review dettagliata in italiano.

**PR:** ${prTitle}
${prBody ? `**Descrizione:** ${prBody}\n` : ""}

**Diff:**
${diff}

Struttura la tua risposta così:

## 🔍 Sommario
Breve descrizione delle modifiche.

## ✅ Punti positivi
Cosa è fatto bene.

## ⚠️ Problemi / Suggerimenti
Elenco numerato di problemi, bug potenziali, o miglioramenti consigliati. Per ogni punto indica: file, riga se disponibile, spiegazione e soluzione suggerita.

## 🔒 Sicurezza
Eventuali problemi di sicurezza rilevati.

## 📋 Conclusione
Verdetto finale: APPROVED / CHANGES REQUESTED / NEEDS DISCUSSION`;

  const message = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 4096,
    messages: [{ role: "user", content: prompt }],
  });

  return message.content[0].text;
}

// ─── Webhook Handlers ─────────────────────────────────────────────────────────

// Triggered when someone comments "/claude review" on a PR
webhooks.on("issue_comment.created", async ({ payload }) => {
  const { comment, issue, repository, installation } = payload;

  // Only react to "/claude review" on PRs (issues have no pull_request field)
  if (!issue.pull_request) return;
  if (!comment.body.trim().toLowerCase().startsWith("/claude review")) return;

  const owner = repository.owner.login;
  const repo = repository.name;
  const pullNumber = issue.number;

  const token = await getInstallationToken(installation.id);
  const octokit = new Octokit({ auth: token });

  // Post a "working on it" reaction
  await octokit.rest.reactions.createForIssueComment({
    owner,
    repo,
    comment_id: comment.id,
    content: "eyes",
  });

  try {
    // Get PR details
    const { data: pr } = await octokit.rest.pulls.get({
      owner,
      repo,
      pull_number: pullNumber,
    });

    const diff = await getFilesChanged(octokit, owner, repo, pullNumber);

    if (!diff) {
      await octokit.rest.issues.createComment({
        owner,
        repo,
        issue_number: pullNumber,
        body: "⚠️ Nessun file modificato trovato in questa PR.",
      });
      return;
    }

    const review = await runClaudeReview(diff, pr.title, pr.body);

    // Post the review as a comment
    await octokit.rest.issues.createComment({
      owner,
      repo,
      issue_number: pullNumber,
      body: `## 🤖 Claude Code Review\n\n${review}\n\n---\n*Generato da [Claude](https://claude.ai) · [claude-github-app](https://github.com)*`,
    });

    // Add a checkmark reaction to the original comment
    await octokit.rest.reactions.createForIssueComment({
      owner,
      repo,
      comment_id: comment.id,
      content: "+1",
    });
  } catch (err) {
    console.error("Error during review:", err);
    await octokit.rest.issues.createComment({
      owner,
      repo,
      issue_number: pullNumber,
      body: `❌ Errore durante la code review: \`${err.message}\``,
    });
  }
});

// ─── Express Setup ────────────────────────────────────────────────────────────

app.use(
  "/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    try {
      await webhooks.verifyAndReceive({
        id: req.headers["x-github-delivery"],
        name: req.headers["x-github-event"],
        signature: req.headers["x-hub-signature-256"],
        payload: req.body.toString(),
      });
      res.status(200).send("OK");
    } catch (err) {
      console.error("Webhook error:", err.message);
      res.status(400).send("Bad Request");
    }
  }
);

app.get("/", (req, res) => {
  res.send("🤖 Claude GitHub App is running!");
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
