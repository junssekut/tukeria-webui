import { describe, expect, test } from 'bun:test';
import { hasAuthFileProblem } from '../src/features/authFiles/constants';

describe('auth file needs attention', () => {
  test('ignores empty messages and healthy status acknowledgements', () => {
    expect(hasAuthFileProblem({ name: 'kiro.json' })).toBe(false);
    expect(hasAuthFileProblem({ name: 'kiro.json', status_message: ' Ready ' })).toBe(false);
  });

  test('identifies account problems in either backend response shape', () => {
    expect(hasAuthFileProblem({ name: 'kiro.json', status_message: 'Session expired' })).toBe(true);
    expect(hasAuthFileProblem({ name: 'kiro.json', statusMessage: 'Session expired' })).toBe(true);
  });
});
