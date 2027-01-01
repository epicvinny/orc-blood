// A browser without a window that draws in software, so that a picture needs no screen and no graphics card. It is slow
// and always gives the same picture on the same computer. For looks and errors only, never for speed.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stopped } from './say.mjs';
import { ENGINES, ENGINE_SYSTEMS, HOME, PARTS, SYSTEMS, engineFolderOf, enginePins, engineProgramOf, folderOf, pins, programOf, systemName, wrong, wrongEngine } from './tools.mjs';

export const CLI = path.join(import.meta.dirname, '..');
const FLAGS = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--force-color-profile=srgb', '--disable-lcd-text',
  // The page itself has to be put together by the same software that draws. Else a canvas with what WebGPU drew stays
  // white (a Mac, where the page would go through Metal), or the browser's graphics process dies (a bare Linux).
  '--use-angle=swiftshader',
  // On Linux that goes through Vulkan, in software too. `--use-angle=vulkan` looks the same on a computer with a driver
  // of its own and dies on a bare one: tests/fresh.sh finds that.
  ...(process.platform === 'linux' ? ['--use-vulkan=swiftshader', '--enable-features=Vulkan', '--disable-vulkan-surface'] : [])];
// For orc speed alone: the real graphics card, and pictures as fast as they come instead of as fast as a screen shows them.
const CARD = ['--mute-audio', '--force-color-profile=srgb', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync',
  ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), ...(process.platform === 'linux' ? ['--enable-unsafe-webgpu', '--use-angle=vulkan', '--enable-features=Vulkan'] : [])];
const ANEW = 'Run: orc doctor --install --again';
const ENGINES_ANEW = 'Run: orc doctor --install --engines --again';
// Silences real audio sinks in headless WPE WebKit on Linux while keeping OfflineAudioContext and software pipelines usable.
const QUIET_GST = 'pulsesink:NONE,pipewiresink:NONE,alsasink:NONE,jackaudiosink:NONE,osssink:NONE,oss4sink:NONE,openalsink:NONE';
const FIREFOX_PREFS = {
  'media.volume_scale': '0.0',
  'media.autoplay.default': 0,
  'browser.shell.checkDefaultBrowser': false,
  'datareporting.policy.dataSubmissionEnabled': false,
  'app.update.enabled': false,
  'browser.aboutwelcome.enabled': false,
};

/** How to get a library that the browser misses, on this computer. */
export function bringsLibrary(library, has = (f) => fs.existsSync(f)) {
  if (has('/usr/bin/apt-get')) return `Run: sudo "${process.execPath}" "${path.join(folderOf('playwright'), 'cli.js')}" install-deps chromium-headless-shell`;
  if (has('/usr/bin/dnf')) return `Run: dnf provides '*/${library}', and then sudo dnf install with the package it names.`;
  if (has('/usr/bin/pacman')) return `Run: pkgfile ${library} or pacman -F ${library}, and then sudo pacman -S with the package it names.`;
  return `Install the package of your system that has ${library}.`;
}

/** How to get a library that optional Firefox or WebKit misses on Linux. */
export function bringsEngineLibrary(engine, library, has = (f) => fs.existsSync(f), home = HOME) {
  if (has('/usr/bin/apt-get')) return `Run: sudo "${process.execPath}" "${path.join(folderOf('playwright'), 'cli.js')}" install-deps ${engine}`;
  const extra = engine === 'webkit' ? ` Playwright's Linux WebKit is built against Ubuntu 24.04 libraries (such as libicu74 and libxml2.so.2); on rolling distributions you can also place them in ${path.join(home, 'webkit-libs')} or point ORC_WEBKIT_LIBS at a folder holding them.` : '';
  if (has('/usr/bin/dnf')) return `Run: dnf provides '*/${library}', and then sudo dnf install with the package it names.${extra}`;
  if (has('/usr/bin/pacman')) return `Run: pkgfile ${library} or pacman -F ${library}, and then sudo pacman -S with the package it names.${extra}`;
  return `Install the package of your system that has ${library}.${extra}`;
}

/** Environment for launching Playwright's WPE WebKit MiniBrowser directly so ORC_WEBKIT_LIBS or ORC_HOME/webkit-libs are respected without touching the stamped folder. */
export function webkitEnv(folder, env = process.env, home = HOME) {
  const wpe = path.join(folder, 'minibrowser-wpe');
  const libs = [path.join(wpe, 'lib'), path.join(wpe, 'sys/lib')];
  for (const dir of (env.ORC_WEBKIT_LIBS ?? '').split(path.delimiter).filter(Boolean)) libs.push(path.resolve(dir));
  const local = path.join(home, 'webkit-libs');
  if (fs.existsSync(local)) libs.push(local);
  return {
    ...env,
    WEBKIT_EXEC_PATH: path.join(wpe, 'bin'),
    WEBKIT_INJECTED_BUNDLE_PATH: path.join(wpe, 'lib'),
    WEBKIT_INSPECTOR_RESOURCES_PATH: path.join(wpe, 'share'),
    WEBKIT_FORCE_COMPLEX_TEXT: '1',
    GST_PLUGIN_FEATURE_RANK: env.GST_PLUGIN_FEATURE_RANK || QUIET_GST,
    LD_LIBRARY_PATH: libs.join(path.delimiter),
  };
}

/** Whether pictures come from the real graphics card: much quicker on a strong one, but another card or driver may draw them a little differently. */
export const onCard = () => process.env.ORC_PICTURES === 'card';

/** `card`: draw with the real graphics card, for measuring. `ownEnd`: whoever calls it ends the browser itself after Ctrl+C or a kill, and has something to save before. */
export async function launch({ ownEnd = false, card = false } = {}) {
  if (!pins) throw stopped(`orc knows no browser for ${systemName}`, SYSTEMS, 'system');
  for (const part of ['playwright', 'browser']) { const w = wrong(part); if (w) throw stopped(`${PARTS[part].name} ${w}`, 'Run: orc doctor --install', part); }
  let chromium;
  try { ({ chromium } = await import(pathToFileURL(path.join(folderOf('playwright'), 'index.mjs')).href)); } catch (e) { throw stopped(`Playwright can't be read: ${e.message.split('\n')[0]}`, ANEW, 'playwright'); }
  try { return await chromium.launch({ executablePath: programOf('browser'), headless: true, args: card || onCard() ? CARD : FLAGS, ...(ownEnd && { handleSIGINT: false, handleSIGTERM: false }) }); } catch (e) {
    const library = /error while loading shared libraries: (\S+?):/.exec(e.message)?.[1];
    if (library) throw stopped(`the browser doesn't start: this computer has no ${library}`, bringsLibrary(library), 'browser');
    throw stopped(`the browser doesn't start: ${e.message.split('\n')[0]}`, ANEW, 'browser');
  }
}

/** Launches Chrome, or an optional browser engine (`firefox` or `webkit`) without a window for browser-host checks. */
export async function launchEngine(name, { ownEnd = false } = {}) {
  if (name === 'chrome') return launch({ ownEnd });
  if (!Object.hasOwn(ENGINES, name)) throw stopped(`there is no browser engine "${name}"`, 'Use one of: chrome, firefox, webkit.', 'engines');
  if (!enginePins?.[name]) throw stopped(`orc has no optional ${name} build for ${systemName}`, ENGINE_SYSTEMS, name);
  const pwWrong = wrong('playwright');
  if (pwWrong) throw stopped(`${PARTS.playwright.name} ${pwWrong}`, 'Run: orc doctor --install', 'playwright');
  const engWrong = wrongEngine(name);
  if (engWrong) throw stopped(`${ENGINES[name].name} ${engWrong}`, 'Run: orc doctor --install --engines', name);
  let pw;
  try { pw = await import(pathToFileURL(path.join(folderOf('playwright'), 'index.mjs')).href); } catch (e) { throw stopped(`Playwright can't be read: ${e.message.split('\n')[0]}`, ANEW, 'playwright'); }
  const common = { headless: true, ...(ownEnd && { handleSIGINT: false, handleSIGTERM: false }) };
  try {
    if (name === 'firefox') return await pw.firefox.launch({ executablePath: engineProgramOf('firefox'), firefoxUserPrefs: FIREFOX_PREFS, ...common });
    return await pw.webkit.launch({ executablePath: engineProgramOf('webkit'), env: webkitEnv(engineFolderOf('webkit')), ...common });
  } catch (e) {
    const library = /error while loading shared libraries: (\S+?):/.exec(e.message)?.[1];
    if (library) throw stopped(`${name} doesn't start: this computer has no ${library}`, bringsEngineLibrary(name, library), name);
    throw stopped(`${name} doesn't start: ${e.message.split('\n')[0]}`, ENGINES_ANEW, name);
  }
}
