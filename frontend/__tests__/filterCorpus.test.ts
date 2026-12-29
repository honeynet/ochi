import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, test } from '@jest/globals';
import { parseDSL } from '../dsl';
import { filterEvent } from '../eventFilter';
import type { Event } from '../event';

interface FilterCorpusCase {
    name: string;
    query: string;
    event: Partial<Event>;
    match: boolean;
}

const defaultEvent: Event = {
    srcHost: '',
    srcPort: '0',
    dstPort: 0,
    sensorID: 'sensor-1',
    timestamp: '2026-01-01T00:00:00Z',
};

const corpusPath = resolve(__dirname, '../../testdata/filter_corpus.json');
const corpus: FilterCorpusCase[] = JSON.parse(readFileSync(corpusPath, 'utf8'));

describe('filter corpus', () => {
    test('contains test cases with unique names', () => {
        expect(corpus.length).toBeGreaterThan(0);
        const names = new Set(corpus.map((c) => c.name));
        expect(names.size).toBe(corpus.length);
    });

    test.each(corpus)('$name', ({ query, event, match }) => {
        const parsed = parseDSL(query);
        expect(parsed.lexErrors).toHaveLength(0);
        expect(parsed.parseErrors).toHaveLength(0);
        expect(parsed.regexErrors).toHaveLength(0);
        expect(parsed.cst).toBeDefined();
        expect(filterEvent({ ...defaultEvent, ...event }, parsed.cst!)).toBe(match);
    });
});
