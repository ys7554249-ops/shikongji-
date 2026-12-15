const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./fixture.cjs');

const image = {
  name: 'Image A', toggle: true, url: 'https://test.invalid/images', key: 'image-test-key',
  model: 'image-model-a', size: '1024x1024', posPrompt: 'positive prompt',
  negPrompt: 'negative prompt', imgRef: 'data:image/png;base64,AA==',
};
const voice = {
  name: 'Voice A', toggle: true, url: 'https://test.invalid/tts', key: 'voice-test-key',
  model: 'voice-model-a', voice: 'echo', temp: 0.7,
};
const config = ({ name, ...settings }) => settings;
const plain = value => JSON.parse(JSON.stringify(value));

async function setup(t) {
  const f = await start();
  t.after(f.close);
  f.w.imgPresets = [image, { ...image, name: 'Image B', model: 'image-model-b' }].map(plain);
  f.w.ttsPresets = [voice, { ...voice, name: 'Voice B', voice: 'male-qn-badao' }].map(plain);
  f.w.saveImgPresets();
  f.w.saveTtsPresets();
  f.w.renderSettings();
  return f;
}

function select(f, id, value) {
  const el = f.$(`#${id}`);
  el.value = value;
  el.dispatchEvent(new f.w.Event('change', { bubbles: true }));
}

for (const engine of ['img', 'tts']) {
  test(`${engine}: changing either preset keeps its selection through save and redraw`, async t => {
    const f = await setup(t);
    for (const index of [0, 1, 0]) {
      const expected = config(f.w[`${engine}Presets`][index]);
      select(f, `${engine}PresetSel`, String(index));
      assert.equal(f.$(`#${engine}PresetSel`).value, String(index));
      assert.deepEqual(plain(f.w[`${engine}Settings`]), expected);
      assert.deepEqual(JSON.parse(f.w.localStorage.getItem(`panda_${engine}_settings`)), expected);
      f.$('#btnSaveAll').click();
      f.w.renderSettings();
      assert.equal(f.$(`#${engine}PresetSel`).value, String(index));
      assert.deepEqual(plain(f.w[`${engine}Settings`]), expected);
    }
    assert.equal(f.errors.length, 0, f.errors.join('\n'));
  });

  test(`${engine}: saving a new preset selects it and deleting it preserves the applied config`, async t => {
    const f = await setup(t);
    select(f, `${engine}PresetSel`, '0');
    const model = f.$(`#${engine}ModelInput`);
    model.value = 'custom-model';
    model.dispatchEvent(new f.w.Event('change', { bubbles: true }));
    f.w.pandaPrompt = async () => 'Custom preset';
    await f.w[engine === 'img' ? 'saveImgPreset' : 'saveTtsPreset']();
    assert.equal(f.$(`#${engine}PresetSel`).value, '2');
    const applied = plain(f.w[`${engine}Settings`]);
    await f.w[engine === 'img' ? 'delImgPreset' : 'delTtsPreset']();
    assert.equal(f.w[`${engine}Presets`].length, 2);
    assert.equal(f.$(`#${engine}PresetSel`).value, '');
    assert.deepEqual(plain(f.w[`${engine}Settings`]), applied);
    assert.deepEqual(JSON.parse(f.w.localStorage.getItem(`panda_${engine}_presets`)),
      plain(f.w[`${engine}Presets`]));
  });
}

test('API preset card loads index zero and keeps engine selections on settings redraw', async t => {
  const f = await setup(t);
  select(f, 'imgPresetSel', '0');
  select(f, 'ttsPresetSel', '1');
  const api = { name: 'API A', url: 'https://test.invalid/v1', key: 'api-test-key',
    model: 'chat-model', limit: 123, temp: 0.4, stream: false };
  f.w.apiPresets = [api];
  f.w.eval('apiPresets = window.apiPresets');
  f.w.openPresetManager();
  f.$('#presetList .preset-card button').click();
  assert.deepEqual(JSON.parse(f.w.localStorage.getItem('panda_api_settings')), config(api));
  assert.equal(f.$('#apiModel').value, api.model);
  assert.equal(f.$('#imgPresetSel').value, '0');
  assert.equal(f.$('#ttsPresetSel').value, '1');
});

test('saving outside settings preserves existing engine configurations', async t => {
  const f = await setup(t);
  select(f, 'imgPresetSel', '0');
  select(f, 'ttsPresetSel', '0');
  f.$('#appView').innerHTML = '';
  f.w.saveAllEngines();
  assert.deepEqual(plain(f.w.imgSettings), config(image));
  assert.deepEqual(plain(f.w.ttsSettings), config(voice));
});

test('legacy voice preset without temperature stays selected after bubbling change and redraw', async t => {
  const f = await setup(t);
  delete f.w.ttsPresets[0].temp;
  select(f, 'ttsPresetSel', '0');
  assert.equal(f.$('#ttsPresetSel').value, '0');
  f.w.renderSettings();
  assert.equal(f.$('#ttsPresetSel').value, '0');
  assert.equal(f.w.ttsSettings.temp, 1);
});

test('image preset preserves empty prompts and extra config through autosave and reopening', async t => {
  const f = await setup(t);
  Object.assign(f.w.imgPresets[0], {
    posPrompt: '', negPrompt: '', key: '  image-test-key  ', customOption: 'keep-existing-value',
  });
  const original = plain(f.w.imgPresets);
  select(f, 'imgPresetSel', '0');
  assert.equal(f.$('#imgPosPrompt').value, '');
  assert.equal(f.$('#imgNegPrompt').value, '');
  f.$('#btnSaveAll').click();
  f.w.imgSettings = JSON.parse(f.w.localStorage.getItem('panda_img_settings'));
  f.w.renderSettings();
  assert.equal(f.$('#imgPresetSel').value, '0');
  assert.equal(f.w.imgSettings.customOption, 'keep-existing-value');
  assert.equal(f.w.imgSettings.key, 'image-test-key');
  assert.equal(f.$('#imgPosPrompt').value, '');
  assert.equal(f.$('#imgNegPrompt').value, '');
  assert.deepEqual(plain(f.w.imgPresets), original);
});

test('custom image dimensions survive preset loading, saving and redraw', async t => {
  const f = await setup(t);
  f.w.imgPresets[0].size = '1536x1024';
  select(f, 'imgPresetSel', '0');
  assert.equal(f.$('#imgSizeSel').value, '1536x1024');
  f.$('#btnSaveAll').click();
  f.w.renderSettings();
  assert.equal(f.w.imgSettings.size, '1536x1024');
  assert.equal(f.$('#imgPresetSel').value, '0');
  assert.equal(f.$('#imgSizeSel').value, '1536x1024');
});
