/** Un APK minimal pour les essais : manifeste binaire et bloc de signature, sans rien d'autre. */
export function fakeApk({ packageName, versionCode, versionName, certificate, padding = 0 }: { packageName: string; versionCode: number; versionName: string; certificate: Buffer; padding?: number }): Buffer {
  const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
  const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
  const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
  const sized = (b: Buffer) => Buffer.concat([u32(b.length), b]);
  const chunk = (type: number, header: number, body: Buffer) => Buffer.concat([u16(type), u16(header), u32(8 + body.length), body]);

  const strings = ['package', 'versionCode', 'versionName', 'manifest', packageName, versionName];
  const data = strings.map((s) => Buffer.concat([Buffer.from([s.length, s.length]), Buffer.from(s), Buffer.from([0])]));
  const offsets = data.map((_, i) => u32(data.slice(0, i).reduce((a, b) => a + b.length, 0)));
  const pool = chunk(0x0001, 28, Buffer.concat([u32(strings.length), u32(0), u32(0x100), u32(28 + strings.length * 4), u32(0), ...offsets, ...data]));
  const attribute = (name: number, type: number, value: number) => Buffer.concat([u32(-1), u32(name), u32(-1), u16(8), Buffer.from([0, type]), u32(value)]);
  const element = chunk(0x0102, 16, Buffer.concat([u32(1), u32(-1), u32(-1), u32(3), u16(20), u16(20), u16(3), u16(0), u16(0), u16(0), attribute(0, 3, 4), attribute(1, 16, versionCode), attribute(2, 3, 5)]));
  const manifest = chunk(0x0003, 8, Buffer.concat([pool, element]));

  const name = Buffer.from('AndroidManifest.xml');
  const local = Buffer.concat([u32(0x04034b50), u16(20), u16(0), u16(0), u32(0), u32(0), u32(manifest.length), u32(manifest.length), u16(name.length), u16(0), name, manifest, Buffer.alloc(padding, 7)]);
  const signer = sized(Buffer.concat([sized(Buffer.concat([sized(Buffer.alloc(8)), sized(sized(certificate))]))]));
  const pair = Buffer.concat([u32(0x7109871a), sized(signer)]);
  const pairs = Buffer.concat([u64(pair.length), pair]);
  const block = Buffer.concat([u64(pairs.length + 24), pairs, u64(pairs.length + 24), Buffer.from('APK Sig Block 42')]);
  const central = Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u32(0), u32(0), u32(manifest.length), u32(manifest.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(0), name]);
  const end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(1), u16(1), u32(central.length), u32(local.length + block.length), u16(0)]);
  return Buffer.concat([local, block, central, end]);
}
