import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createIdentity, decryptMessage, encryptMessage, openAudio, openBackup, restoreIdentity, safetyCode, sealAudio, sealBackup, serialize, toBase64 } from '../src/lib/e2ee';
import app from './fixtures/e2ee-app.json';

const utf8 = (s: string) => new TextEncoder().encode(s);

describe('messages chiffrés', () => {
  it('lit ce que l’application a chiffré', async () => {
    const bob = restoreIdentity(app.bob);
    expect(await decryptMessage(app.envelope, bob, app.alicePublic, app.context)).toBe(app.text);
    expect(new TextDecoder().decode(await openAudio(app.audio.data, app.audio.key))).toBe('un son');
    expect((await openBackup(app.backup, 'mot de passe é', 1000))?.publicKey).toBe(app.alicePublic);
    expect(await safetyCode(app.devices)).toBe(app.safetyCode);
  });

  it('refuse un autre appareil, une autre conversation et un mauvais mot de passe', async () => {
    const [alice, bob, eve] = [createIdentity(), createIdentity(), createIdentity()];
    const devices = [alice, bob].map((d, i) => ({ userId: `u${i + 1}`, deviceId: d.deviceId, publicKey: d.publicKey }));
    const envelope = await encryptMessage('salut', alice, devices, 'c|u1');
    expect(await decryptMessage(envelope, bob, alice.publicKey, 'c|u1')).toBe('salut');
    expect(await decryptMessage(envelope, bob, alice.publicKey, 'autre|u1')).toBeNull();
    expect(await decryptMessage(envelope, bob, eve.publicKey, 'c|u1')).toBeNull();
    expect(await decryptMessage(envelope, eve, alice.publicKey, 'c|u1')).toBeNull();
    expect(await openBackup(await sealBackup(alice, 'le bon mot', 1000), 'un autre', 1000)).toBeNull();
  });

  // À la demande : écrit ce que le site chiffre, pour le faire lire par l'application.
  it.runIf(process.env.WEB_FIXTURE)('écrit un exemple pour l’application', async () => {
    const [alice, bob] = [createIdentity(), createIdentity()];
    const devices = [alice, bob].map((d, i) => ({ userId: `u${i + 1}`, deviceId: d.deviceId, publicKey: d.publicKey }));
    const context = 'conversation|u1';
    const words = 'Bonjou, sa k ap fèt ? 🌹';
    writeFileSync(process.env.WEB_FIXTURE!, JSON.stringify({
      alice: serialize(alice), bob: serialize(bob), alicePublic: alice.publicKey, devices, context, text: words,
      envelope: await encryptMessage(words, alice, devices, context), safetyCode: await safetyCode(devices),
      audio: await sealAudio(utf8('un son')), backup: await sealBackup(alice, 'mot de passe é', 1000),
    }));
    expect(toBase64(alice.seed)).toHaveLength(44);
  });
});
