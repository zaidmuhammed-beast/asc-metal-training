'use strict';
const crypto = require('crypto');
const db = require('./db');

const DEFAULTS = require('../config/screening.json');
const DEFAULT_COURSES = require('../config/courses.json').modules;

// Admin edits (scoring rules and courses) are stored in the db and fall back to
// the config files. refresh() runs at the start of every API request; get()
// and courses() read the cache.
let saved = null;
let savedCourses = null;
const refresh = async () => { [saved, savedCourses] = await Promise.all([db.getSettings(), db.getCourses()]); };
const get = () => ({ ...structuredClone(DEFAULTS), ...(saved || {}) });

async function update(patch) {
  const next = { ...get(), ...patch };
  const n = v => Number.isFinite(Number(v)) ? Number(v) : NaN;
  const nums = [next.weights.resume, next.weights.assessment, ...Object.values(next.thresholds)].map(n);
  if (nums.some(v => Number.isNaN(v) || v < 0 || v > 100)) throw new Error('Weights and thresholds must be numbers between 0 and 100.');
  if (!Array.isArray(next.resumeProfile?.skills)) throw new Error('resumeProfile.skills must be a list.');
  await db.setSettings(next);
  saved = next;
  return next;
}

const courses = () => savedCourses?.modules || DEFAULT_COURSES;
const totalCheckpoints = () => courses().reduce((s, m) => s + m.checkpoints.length, 0);

// ---------------------------------------------------------------- course editing
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const newId = prefix => `${prefix}-${crypto.randomBytes(3).toString('hex')}`;
const ID_RE = /^[a-z0-9-]{1,40}$/;

function normalizeModules(input) {
  if (!Array.isArray(input) || input.length === 0) throw new Error('Add at least one video.');
  if (input.length > 30) throw new Error('A course can have at most 30 videos.');
  const ids = new Set();
  return input.map((raw, mi) => {
    const label = `Video ${mi + 1}`;
    const title = str(raw.title, 80);
    if (!title) throw new Error(`${label}: enter a title.`);
    let id = ID_RE.test(raw.id || '') && !ids.has(raw.id) ? raw.id : newId('m');
    ids.add(id);

    const videoUrl = str(raw.videoUrl, 500);
    if (videoUrl && !/^https:\/\/[^\s<>"]+$/i.test(videoUrl)) throw new Error(`${label}: the video link must start with https://`);
    const durationSec = Math.round(Number(raw.durationSec));
    if (!Number.isFinite(durationSec) || durationSec < 5 || durationSec > 4 * 3600) throw new Error(`${label}: length must be between 0:05 and 4:00:00.`);

    const chapters = (Array.isArray(raw.chapters) ? raw.chapters : []).slice(0, 20).map(c => ({
      at: Math.min(Math.max(Math.round(Number(c.at) || 0), 0), durationSec - 1),
      title: str(c.title, 100), text: str(c.text, 600)
    })).filter(c => c.title || c.text).sort((a, b) => a.at - b.at);
    if (!videoUrl && chapters.length === 0) throw new Error(`${label}: add a video link or at least one slide.`);
    if (chapters.length) chapters[0].at = 0;

    const cpIds = new Set();
    const checkpoints = (Array.isArray(raw.checkpoints) ? raw.checkpoints : []).map((q, qi) => {
      const ql = `${label}, question ${qi + 1}`;
      const question = str(q.question, 300);
      if (!question) throw new Error(`${ql}: enter the question.`);
      const options = (Array.isArray(q.options) ? q.options : []).map(o => str(o, 200)).filter(Boolean);
      if (options.length < 2 || options.length > 6) throw new Error(`${ql}: give between 2 and 6 answers.`);
      const answerIndex = Number(q.answerIndex);
      if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) throw new Error(`${ql}: mark the correct answer.`);
      const at = Math.round(Number(q.at));
      if (!Number.isFinite(at) || at < 1 || at >= durationSec) throw new Error(`${ql}: the pause time must be inside the video.`);
      const cid = ID_RE.test(q.id || '') && !cpIds.has(q.id) ? q.id : newId(id);
      cpIds.add(cid);
      return { id: cid, at, question, options, answerIndex, explanation: str(q.explanation, 400) };
    }).sort((a, b) => a.at - b.at);
    if (checkpoints.length === 0) throw new Error(`${label}: add at least one question.`);
    if (checkpoints.length > 30) throw new Error(`${label}: at most 30 questions per video.`);

    const tags = (Array.isArray(raw.tags) ? raw.tags : String(raw.tags || '').split(',')).map(t => str(t, 30)).filter(Boolean).slice(0, 8);
    return { id, title, tags, videoUrl, durationSec, chapters, checkpoints };
  });
}

async function updateCourses(modules) {
  const next = { modules: normalizeModules(modules), updatedAt: new Date().toISOString() };
  await db.setCourses(next);
  savedCourses = next;
  return next.modules;
}

async function resetCourses() {
  await db.deleteCourses();
  savedCourses = null;
  return courses();
}

module.exports = { get, refresh, update, courses, totalCheckpoints, updateCourses, resetCourses, normalizeModules };
