import { pathToFileURL } from 'node:url';
import { api, findOrCreateIssue, loadNames } from './notify.mjs';

const TITLE = 'Inbox';
const BODY = 'New messages from the contact form land in the Notion inbox. This issue only says that one arrived.';
const TYPES = ['bug', 'question', 'suggestion'];

export async function run({ env = process.env, fetch: f = fetch, log = console.log, names } = {}) {
  try {
    const list = names || loadNames();
    const type = env.INBOX_TYPE;
    const product = env.INBOX_PRODUCT;
    if (!TYPES.includes(type) || !Object.hasOwn(list, product)) {
      log('warning: inbox note was not posted: unknown type or product');
      return 0;
    }
    const repo = env.GITHUB_REPOSITORY;
    const issue = await findOrCreateIssue({ fetch: f, env, repo, title: TITLE, body: BODY });
    await api(f, env, `/repos/${repo}/issues/${issue.number}/comments`, 'POST',
      { body: `New ${type} · ${list[product]} — open Inbox in Notion.` });
    log(`inbox: commented on #${issue.number}`);
  } catch (e) {
    log(`warning: inbox note was not posted: ${e.message}`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await run());
}
