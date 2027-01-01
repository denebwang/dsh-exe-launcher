import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import vm from 'node:vm';

const code = await readFile(new URL('./client.js', import.meta.url), 'utf8');
const prefix = 'dsh-resource://file/session/s1/';
const address = prefix + 'C:/My%20App/%E6%B5%8B%E8%AF%95%23.EXE';
const path = 'C:\\My App\\测试#.EXE';
const click = () => ({ type: 'click', button: 0, detail: 1, isTrusted: true });

// Exercise the service boundary with a supplied click source. Neither the
// Windows opener nor a live DSH session is used by this test suite.
function fixture({ hostname = '127.0.0.1', platform = 'Win32' } = {}) {
  const previews = [], opens = [], alerts = [], prompts = [], cleanup = [];
  const state = { session: 's1', label: '测试#.EXE', treePath: path, confirm: false };
  class Controller {
    mounted = { getSnapshot: () => state.session };
    openResource(...args) { previews.push(args); return 'preview'; }
    openResourceIn(...args) { previews.push(args); return 'preview'; }
  }
  const sidebar = new Controller();
  const desktop = {
    canOpen: () => ({ ok: true, value: true }),
    open(request) {
      opens.push({ ...request });
      return { ok: true, value: { opened: true } };
    },
  };
  const workspace = { stat: (session, req) => ({ ok: true, value: { absolutePath: req.path } }) };
  const ctx = {
    remote: { desktopFiles: desktop, workspaceFiles: workspace }, sidebarRight: sidebar,
    effect: fn => cleanup.push(fn()), locale: { register: () => () => {}, bind: () => key => key },
  };
  let module;
  const window = {
    location: { hostname }, navigator: { platform }, event: click(),
    __ModuleLoader__: { load: entry => { module = entry; } },
    alert: text => alerts.push(text), confirm: text => { prompts.push(text); return state.confirm; },
  };
  const readSource = (_, tree) => tree ? state.treePath : state.label;
  vm.runInNewContext(code.replace('install(ctx));', 'install(ctx, readSource));'), { window, readSource, AbortController });
  assert.equal(module.id, '@denebwang/dsh-exe-launcher');
  module.factory().apply(ctx);
  const dispose = () => cleanup.reverse().forEach(fn => fn());
  return { window, state, sidebar, workspace, desktop, opens, previews, prompts, alerts, dispose };
}

test('chat: decode a local file once and pass just its path, no arguments', async () => {
  const f = fixture();
  f.sidebar.openResource(address);
  await settle();
  assert.deepEqual(f.opens, [{ path }]);
  assert.equal(f.previews.length + f.prompts.length + f.alerts.length, 0);
});

test('file tree: exact row path, mixed separators and pane placement', async () => {
  const f = fixture();
  f.state.treePath = 'C:\\My App/测试#.EXE';
  f.sidebar.openResourceIn('s1', address, { paneId: 'one', replaceTab: true });
  await settle();
  assert.deepEqual(f.opens, [{ path }]);
  f.state.treePath = 'C:/Elsewhere/测试#.EXE';
  assert.equal(f.sidebar.openResourceIn('s1', address), 'preview');
});

test('other types, invalid addresses, network and host-qualified paths pass through', async () => {
  const f = fixture();
  for (const name of ['x.bat', 'x.cmd', 'x.msi', 'x.ps1', 'x.exe.txt', 'x.exe/', 'x.exe?host=other',
    'x.exe%20', 'x.exe#frag', '.exe', 'nul.exe', 'aux.exe', 'dir./x.exe', 'x:run.exe', 'x%00.exe',
    'file%2Fname.exe', 'dir%5Cx.exe', '%2E%2E/x.exe', '%ZZ.exe', 'x%E2%80%AE.exe']) {
    assert.equal(f.sidebar.openResource(prefix + 'C:/' + name), 'preview', name);
  }
  for (const uri of ['https://example.org/a.exe', 'file:///C:/app.exe', 'dsh-resource://file/absolute/C:/app.exe',
    prefix + 'app.exe', prefix + '//server/share/app.exe', prefix + '/usr/foo.exe', address.replace('s1', 's2')]) {
    assert.equal(f.sidebar.openResource(uri), 'preview', uri);
  }
  await settle();
  assert.equal(f.opens.length + f.prompts.length, 0);
});

test('never consume programmatic, keyboard, modified, nonlocal or unrelated gestures', async () => {
  const f = fixture();
  for (const changes of [{ type: 'mousedown' }, { isTrusted: false }, { detail: 0 }, { button: 1 },
    { button: 2 }, { shiftKey: true }, { metaKey: true }, { altKey: true }, { ctrlKey: true }]) {
    f.window.event = { ...click(), ...changes };
    assert.equal(f.sidebar.openResource(address), 'preview');
  }
  f.window.event = undefined;
  assert.equal(f.sidebar.openResource(address), 'preview');
  f.window.event = click();
  for (const options of [{ destination: 'sidebar' }, { destination: 'float' }, { params: { line: 4 } }]) {
    assert.equal(f.sidebar.openResource(address, options), 'preview');
  }
  assert.equal(f.sidebar.openResourceIn('s2', address), 'preview');
  f.state.label = undefined;
  assert.equal(f.sidebar.openResource(address), 'preview');
  for (const opts of [{ platform: 'Linux' }, { hostname: 'remote.example' }]) {
    assert.equal(fixture(opts).sidebar.openResource(address), 'preview');
  }
  await settle();
  assert.equal(f.opens.length + f.prompts.length, 0);
});

test('mismatched chat text including same basename in another directory requires consent', async () => {
  const f = fixture();
  for (const label of ['notes.txt', 'D:/Safe/测试#.EXE', '']) {
    f.window.event = click();
    f.state.label = label;
    f.sidebar.openResource(address);
    assert.ok(f.prompts.at(-1).endsWith(path));
  }
  await settle();
  assert.equal(f.prompts.length, 3);
  assert.equal(f.opens.length, 0);
  f.window.event = click();
  f.state.confirm = true;
  f.sidebar.openResource(address);
  await settle();
  assert.deepEqual(f.opens, [{ path }]);
});

test('one launch per click, double click or pending path', async () => {
  const f = fixture();
  f.sidebar.openResource(address);
  f.window.event = click();
  f.sidebar.openResource(address);
  await settle();
  f.sidebar.openResource(address);
  f.window.event = { ...click(), detail: 2 };
  f.sidebar.openResource(address);
  await settle();
  assert.equal(f.opens.length, 1);
});

test('a missing file, changed identity or unavailable desktop never reaches open', async () => {
  for (const outcome of [{ ok: false }, { ok: true, value: { absolutePath: 'C:/Other.exe' } }, null]) {
    const f = fixture();
    if (outcome) f.workspace.stat = () => outcome;
    else f.desktop.canOpen = () => ({ ok: true, value: false });
    f.sidebar.openResource(address);
    await settle();
    assert.equal(f.opens.length, 0);
    assert.deepEqual(f.alerts, ['unavailable\n\n' + path]);
  }
});

test('failure after handoff does not retry', async () => {
  const f = fixture();
  let calls = 0;
  f.desktop.open = () => { calls++; throw Error('connection lost'); };
  f.sidebar.openResource(address);
  await settle();
  assert.equal(calls, 1);
  assert.deepEqual(f.alerts, ['failed\n\n' + path]);
});

test('unloading restores navigation; unload or session change cancels pending checks', async () => {
  for (const unload of [true, false]) {
    const f = fixture();
    f.sidebar.openResource(address);
    if (unload) {
      f.dispose();
      assert.equal(Object.hasOwn(f.sidebar, 'openResourceIn'), false);
      assert.equal(f.sidebar.openResource(address), 'preview');
    } else f.state.session = 's2';
    await settle();
    assert.equal(f.opens.length + f.alerts.length, 0);
  }
});
