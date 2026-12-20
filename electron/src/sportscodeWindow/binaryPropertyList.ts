// Read only the primitive/container shapes needed by the observed files. Never
// instantiate archived classes or recursively expand the whole object graph.
export class UnsupportedWindow extends Error {}
export function demand(test: unknown, reason: string): asserts test {
  if (!test) throw new UnsupportedWindow(reason);
}
export class BinaryPropertyList {
  readonly root: number;
  private readonly offsets: number[];
  private readonly refWidth: number;
  private readonly end: number;
  private readonly texts = new Map<number, string>();
  private visits = 0;

  constructor(private readonly data: Buffer) {
    const trailer = data.length - 32;
    demand(
      trailer >= 8 && data.subarray(0, 8).toString() === 'bplist00',
      'バイナリplistではありません。',
    );
    const width = data[trailer + 6];
    this.refWidth = data[trailer + 7];
    demand(
      [1, 2, 4, 8].includes(width) && [1, 2, 4, 8].includes(this.refWidth),
      '未対応の参照形式です。',
    );
    const count = this.uint(trailer + 8, 8, data.length);
    this.root = this.uint(trailer + 16, 8, data.length);
    this.end = this.uint(trailer + 24, 8, data.length);
    demand(
      count > 0 &&
        count <= 120000 &&
        this.root < count &&
        this.end >= 8 &&
        this.end + count * width === trailer,
      'plistのオブジェクト表が不正か、大きすぎます。',
    );
    this.offsets = Array.from({ length: count }, (_, i) => {
      const at = this.uint(this.end + i * width, width, trailer);
      demand(at >= 8 && at < this.end, 'オブジェクト位置が不正です。');
      return at;
    });
  }
  private uint(at: number, width: number, end: number): number {
    demand(
      width >= 1 && width <= 8 && at >= 0 && at + width <= end,
      '数値の境界が不正です。',
    );
    let n = 0;
    for (let i = 0; i < width; i++) n = n * 256 + this.data[at + i];
    demand(Number.isSafeInteger(n), '数値が大きすぎます。');
    return n;
  }
  private at(index: number): number {
    demand(
      ++this.visits < 2_000_000 &&
        Number.isInteger(index) &&
        index >= 0 &&
        index < this.offsets.length,
      '読込上限を超えたか、不正な参照です。',
    );
    return this.offsets[index];
  }
  // Primitive family only. Never instantiate an archived object or read
  // its text/data when recording the shape of a field.
  markerFamily(index: number): number {
    return this.data[this.at(index)] >> 4;
  }
  private span(index: number, type: number, stride: number): [number, number] {
    let pos = this.at(index);
    const marker = this.data[pos++];
    demand(marker >> 4 === type, '未対応のフィールド型です。');
    let size = marker & 15;
    if (size === 15) {
      demand(pos < this.end && this.data[pos] >> 4 === 1, '要素数が不正です。');
      const width = 2 ** (this.data[pos++] & 15);
      size = this.uint(pos, width, this.end);
      pos += width;
    }
    demand(size <= (this.end - pos) / stride, 'フィールドの長さが不正です。');
    return [pos, size];
  }
  text(index: number, limit: number): string {
    const at = this.at(index);
    const type = this.data[at] >> 4;
    demand(type === 5 || type === 6, '文字列ではありません。');
    const [pos, length] = this.span(index, type, type === 5 ? 1 : 2);
    demand(length <= limit, '文字数が上限を超えています。');
    const cached = this.texts.get(index);
    if (cached !== undefined) return cached;
    const value =
      type === 5
        ? this.data.toString('latin1', pos, pos + length)
        : new TextDecoder('utf-16be').decode(
            this.data.subarray(pos, pos + length * 2),
          );
    this.texts.set(index, value);
    return value;
  }
  dict(index: number, max = 256): Map<string, number> {
    const [pos, n] = this.span(index, 13, 2 * this.refWidth);
    demand(n <= max, '辞書が大きすぎます。');
    const values = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const key = this.text(
        this.uint(pos + i * this.refWidth, this.refWidth, this.end),
        256,
      );
      demand(!values.has(key), '辞書のキーが重複しています。');
      values.set(
        key,
        this.uint(pos + (n + i) * this.refWidth, this.refWidth, this.end),
      );
    }
    return values;
  }
  array(index: number, max: number): number[] {
    const [pos, n] = this.span(index, 10, this.refWidth);
    demand(n <= max, '配列が大きすぎます。');
    return Array.from({ length: n }, (_, i) =>
      this.uint(pos + i * this.refWidth, this.refWidth, this.end),
    );
  }
  bytes(index: number): Buffer {
    const [p, n] = this.span(index, 4, 1);
    return this.data.subarray(p, p + n);
  }
  uid(index: number): number {
    const p = this.at(index);
    const b = this.data[p];
    demand(b >> 4 === 8, 'UIDではありません。');
    return this.uint(p + 1, (b & 15) + 1, this.end);
  }
  integer(index: number): number {
    const p = this.at(index);
    const b = this.data[p];
    demand(b >> 4 === 1, '整数ではありません。');
    return this.uint(p + 1, 2 ** (b & 15), this.end);
  }
  coordinate(index: number): number {
    const p = this.at(index);
    const marker = this.data[p];
    if (marker >> 4 === 1) {
      if (marker === 0x13) {
        demand(p + 9 <= this.end, '整数の境界が不正です。');
        const value = Number(this.data.readBigInt64BE(p + 1));
        demand(Number.isSafeInteger(value), '整数の精度を保持できません。');
        return value;
      }
      return this.integer(index);
    }
    demand(marker === 0x22 || marker === 0x23, '未対応の座標形式です。');
    const width = marker === 0x22 ? 4 : 8;
    demand(p + 1 + width <= this.end, '座標の境界が不正です。');
    const value =
      width === 4
        ? this.data.readFloatBE(p + 1)
        : this.data.readDoubleBE(p + 1);
    demand(Number.isFinite(value), '有限の座標ではありません。');
    return value;
  }
  boolean(index: number): boolean {
    const marker = this.data[this.at(index)];
    demand(marker === 8 || marker === 9, '真偽値ではありません。');
    return marker === 9;
  }
  isFalse(index: number): boolean {
    return this.data[this.at(index)] === 8;
  }
}
