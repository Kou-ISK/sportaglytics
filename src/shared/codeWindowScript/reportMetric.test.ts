import { expect, it } from 'vitest';
import { parseReportMetric } from './reportMetric';
import { evaluateMetric } from './metricValue';

const names = {
  row: new Map([
    ['a', 'A'],
    ['b', 'B'],
  ]),
  label: new Map<string, string>(),
};
const share = [
  "$home = length instances where row = #'a'",
  '$away = length instances where row = #"b"',
  '$total = $home + $away',
  '$p = $away / $total',
  '$percent = ROUND ($p * 100, 0)',
  'SHOW $percent',
].join('\r\n');

function run(source: string, inputs: number[]) {
  const program = parseReportMetric(source, names);
  if (!program) throw new Error('Missing metric');
  const values = inputs.slice();
  return evaluateMetric(program, () => values.shift());
}

it('uses saved row names, aggregates exact seconds and distinguishes 0 from a missing denominator', () => {
  const program = parseReportMetric(share, names);
  expect(program?.operations.slice(0, 2)).toMatchObject([
    { query: { row: 'A' } },
    { query: { row: 'B' } },
  ]);
  expect(run(share, [1, 2])).toEqual({ value: 67, display: '67%' });
  expect(run(share, [10, 0])).toEqual({ value: 0, display: '0%' });
  expect(run(share, [0, 0])).toEqual({ value: null, display: '分母なし' });
  expect(run(share, [Infinity, 0]).value).toBeNull();
});

it('converts total seconds without wrapping minutes and rounds across a minute boundary', () => {
  const value = '$v = LENGTH INSTANCES WHERE ROW = "A"\nSHOW ';
  expect(run(value + 'TIMER ($v, 2)', [3601.123]).display).toBe('1:00:01.12');
  expect(run(value + 'TIMER2 ($v,2)', [3601.123]).display).toBe('60:01.12');
  expect(run(value + 'TIMER2 ($v,2)', [59.999]).display).toBe('01:00.00');
  expect(run('show length instances where row = "A"', [1.25]).display).toBe(
    '1.25 秒',
  );
  expect(
    run(value + 'ROUND ($v,2)\nshow instances where row = "A"', [2.896])
      .display,
  ).toBe('2.9 秒');
});

it('uses the raw quotient for means and combines several independent counts exactly once per term', () => {
  const avg =
    '$s = LENGTH INSTANCES WHERE ROW = "A"\n$n = COUNT INSTANCES WHERE ROW = "A"\n$mean = round (($s / $n) ,1)\nSHOW TIMER2 ($mean,1)';
  expect(run(avg, [9.5, 3]).display).toBe('00:03.2');
  expect(run(avg, [0, 0]).value).toBeNull();
  const combined = [
    '$a = count "Pass" and "Won" where row = "A"',
    '$b = count "Pass" and "Won" where row = "B"',
    '$c = $a + $b',
    '$d = count "Shot" where row = "B"',
    '$e = $c + $d',
    'SHOW $e',
  ].join('\n');
  expect(run(combined, [3, 5, 1]).display).toBe('9件');
});

it('binds the two Hudl LENGTH examples as read-only measurements', () => {
  const row = '$var = instances where row = "Test Row 1"\nshow length $var';
  const label = '$var = length "label 1" where row = "Test Row 2"\nshow $var';
  expect(parseReportMetric(row, names)?.operations).toEqual([
    {
      kind: 'measure',
      unit: 'seconds',
      query: { kind: 'row', row: 'Test Row 1' },
    },
  ]);
  expect(parseReportMetric(label, names)?.operations).toEqual([
    {
      kind: 'measure',
      unit: 'seconds',
      query: { kind: 'row', row: 'Test Row 2', labels: { left: 'label 1' } },
    },
  ]);
  for (const bad of [
    row + '\nEXIT',
    row.replace('length $var', 'length $other'),
    row.replace('instances', 'length instances'),
    row.replace('instances', '"name"'),
    label.replace('show', 'show length'),
    label.replace(' = "Test', ' != "Test'),
    label.replace('"label 1"', '"a" OR "b"'),
    label.replace('"label 1"', '#"unknown"'),
    label.replace('length ', ''),
    label.replaceAll('$var', '$THIS_BUTTON'),
  ])
    expect(parseReportMetric(bad, names)).toBeUndefined();
});

it.each([
  share + '\nSHOW $home',
  share.replace('$p * 100', '$p * 10'),
  share.replace('$total = $home + $away', '$total = $unknown + $away'),
  share.replace('$home + $away', '$away'),
  share.replace('$total =', '$away ='),
  share.replace('length', 'count'),
  share.replace('#"b"', '#"missing"'),
  share.replace('SHOW $percent', 'RENAME $percent'),
  '$x = LENGTH INSTANCES WHERE ROW = "A"\nSHOW $x\nSHOW INSTANCES WHERE ROW = "B"',
  '$a = COUNT INSTANCES WHERE ROW = "A"\nSHOW $a',
  'SHOW COUNT INSTANCES WHERE ROW = "A"',
  'SHOW LENGTH "Pass" WHERE ROW = "A"',
  'SHOW LENGTH INSTANCES WHERE ROW = ($THIS_BUTTON)',
  'SHOW LENGTH INSTANCES WHERE ROW = "A" LIMIT 3',
  'SHOW LENGTH INSTANCES WHERE ROW = "A"\nEXIT',
  'SHOW LENGTH INSTANCES WHERE ROW = "A"\nSHOW TIMER ($x, 0)',
  'SHOW LENGTH INSTANCES WHERE ROW = "A"' + ' '.repeat(16384),
  '$x = $x + $x\nSHOW $x',
  '$a = COUNT INSTANCES WHERE ROW = "A"\nSHOW TIMER2 ($a, 0)',
  '$x = LENGTH INSTANCES WHERE ROW = "A"\nSHOW ROUND ($x,4)',
])(
  'does not partially interpret ambiguous, unsupported or existing count-only syntax %#',
  (source) => {
    expect(parseReportMetric(source, names)).toBeUndefined();
  },
);

it('distinguishes numeric rounding, absolute values and fixed-width strings', () => {
  for (const [source, display] of [
    ['FLOOR(34.235,2)', '34.23'],
    ['FLOOR(3423.456,-2)', '3400'],
    ['CEILING(34.23001,2)', '34.24'],
    ['CEILING(3423.456,-2)', '3500'],
    ['DECIMAL(3423.456,-2)', '3400'],
    ['DECIMAL(34.235,2)', '34.23'],
    ['FLOOR(0.29,2)', '0.29'],
    ['CEILING(1.1,2)', '1.1'],
    ['ABS(-5*2)', '10'],
    ['ROUND(2.49,0)', '2'],
  ])
    expect(run('show ' + source, []).display).toBe(display);
  const duration = '$t = LENGTH INSTANCES WHERE ROW = "One"\n';
  expect(run(duration + '$s = DECIMAL($t,3)\nSHOW $s', [2.1])).toEqual({
    value: null,
    display: '2.100',
  });
  expect(run(duration + 'SHOW CEILING($t,2)', [2.011]).display).toBe('2.02 秒');
  expect(run(duration + 'SHOW FLOOR($t,2)', [2.019]).display).toBe('2.01 秒');
  expect(
    run(
      '$a = LENGTH INSTANCES WHERE ROW = "A"\n$b = LENGTH INSTANCES WHERE ROW = "B"\n$c = $a+$b\n$d = ($a/$c)*100\n$e = ROUND($d,0) + "%"\nSHOW $e',
      [2, 1],
    ).display,
  ).toBe('67%');
});

it('never treats text as numeric input or interprets partial programs', () => {
  for (const source of [
    'SHOW DECIMAL(2,1)\nEXIT',
    'SHOW FLOOR(3,1.5)',
    'SHOW CEILING(1e4,0)',
    '$d = DECIMAL(2,1)\nSHOW ROUND($d,0)',
    'SHOW ABS(-2*3*4)',
    'SHOW ABS(UNKNOWN())',
    'SHOW FLOOR($missing,2)',
    'SHOW END instances\nUNKNOWN',
    'SHOW OVERLAP_LENGTH instances WHERE ROW = "First"',
    '$t = END instances\nSHOW TIMER($t,2)\nSHOW INSTANCES WHERE ROW = "other"',
  ])
    expect(parseReportMetric(source, names)).toBeUndefined();
  expect(parseReportMetric('SHOW CEILING(1,2)', names, false)).toBeUndefined();
});

it('retains decimal boundaries across arithmetic and presentation', () => {
  const prefix = share.split('\r\n').slice(0, 3).join('\n') + '\n';
  expect(run(prefix + 'SHOW CEILING($total,2)', [0.1, 0.2]).display).toBe(
    '0.3 秒',
  );
  expect(run(prefix + 'SHOW CEILING($total,2)', [0.100001, 0.2]).display).toBe(
    '0.31 秒',
  );
  expect(run(prefix + 'SHOW DECIMAL($total,2)', [0.7, 0.1]).display).toBe(
    '0.80',
  );
  expect(run(share, [143, 57]).display).toBe('29%');
  expect(run(share, [1.43, 0.57]).display).toBe('29%');
  expect(run(share, [143.00001, 57]).display).toBe('28%');
  expect(run('SHOW ROUND(1.005,2)', []).display).toBe('1.01');
});

it('rejects contradictory duration scopes and evaluates one explicitly rounded numerator', () => {
  const source = [
    '$a=LENGTH INSTANCES AND "Day" WHERE ROW="Left"',
    '$b=LENGTH INSTANCES AND "Day" WHERE ROW="Right"',
    '$t=$a+$b',
    '$q=$b/$t*100',
    '$r=ROUND($q,2)',
    'SHOW $r+" %"',
  ].join('\n');
  expect(run(source, [2,1]).display).toBe('33.33 %');
  expect(run(source.replace('" %"', '"%"'), [1,0]).display).toBe('0%');
  expect(run(source, [0,0]).display).toBe('分母なし');
  expect(parseReportMetric(source,names,true,false)).toBeUndefined();
  for(const invalid of [
    source.replace(' AND "Day"', ''),
    source.replace('"Day"', '"Night"'),
    source.replace('"Left"', '"Right"'),
    source.replace('$a+$b', '$a+$a'),
    source.replace('$b/$t', '$b/$a'),
    source.replace('$q=', '$T='),
    source.replace('SHOW $r', 'SHOW $t'),
    source.replace('" %"', '"  %"'),
    source.replace('AND "Day"', 'AND INSTANCES'),
    source + '\nPUSH BUTTON DOWN "B"',
  ]) expect(parseReportMetric(invalid,names),invalid).toBeUndefined();
});

it('converts an integer before concatenation without creating a numeric signal', () => {
  expect(run('show string (3+2) + "2"', [])).toEqual({
    display: '52',
    value: null,
  });
  const source = '$n = COUNT INSTANCES WHERE ROW = "A"\n';
  expect(run(source + 'SHOW STRING($n)', [0])).toEqual({ display: '0', value: null });
  expect(run(source + 'SHOW STRING($n) + " 場面"', [7]).display).toBe('7 場面');
  expect(run(source + 'SHOW STRING($n)', [1.2]).display).toBe('算出不可');
  for (const invalid of [
    source + 'SHOW STRING($n) + 2',
    source + 'SHOW STRING($other)',
    source + 'SHOW STRING($n)\nSHOW INSTANCES WHERE ROW = "A"',
    source.replace('COUNT', 'LENGTH') + 'SHOW STRING($n)',
    'SHOW STRING(3.2)',
    'SHOW STRING(-1)',
    'SHOW STRING(4) + "1"\nPUSH BUTTON UP #"id"',
  ]) expect(parseReportMetric(invalid, names)).toBeUndefined();
  expect(parseReportMetric('SHOW STRING(4)', names, false)).toBeUndefined();
});

it('keeps signed NUMBER conversions inside an entire read-only display', () => {
  expect(run('show number ("-5") + 8', [])).toEqual({value:3,display:'3'});
  expect(run('SHOW NUMBER ("")', [])).toEqual({value:0, display:'0'});
  expect(run('SHOW NUMBER("-12")', []).value).toBe(-12);
  for (const text of ['.', '1e2', '0x20', ' 3', '4.7', '2+3', '#id', '9'.repeat(16)]) {
    expect(parseReportMetric('SHOW NUMBER("' + text + '")', names)).toBeUndefined();
  }
  for (const extra of [' + "1"', '\nPUSH BUTTON UP #"x"', '\nSHOW INSTANCES WHERE ROW = "A"'])
    expect(parseReportMetric('SHOW NUMBER("2")' + extra, names)).toBeUndefined();
  expect(parseReportMetric('SHOW NUMBER("")', names, false)).toBeUndefined();
});
