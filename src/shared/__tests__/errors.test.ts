import { describe, expect, it } from 'bun:test';
import {
  NotFoundError,
  ValidationError,
  PermissionDeniedError,
  ToolValidationError,
  ToolPermissionDeniedError,
  TokenBudgetExhaustedError,
} from '../errors';

describe('NotFoundError', () => {
  it('is an instance of Error', () => {
    const err = new NotFoundError('Agent', '123');
    expect(err).toBeInstanceOf(Error);
  });

  it('includes resource and id in message', () => {
    const err = new NotFoundError('Agent', 'abc-123');
    expect(err.message).toContain('Agent');
    expect(err.message).toContain('abc-123');
  });

  it('has name set to NotFoundError', () => {
    const err = new NotFoundError('Skill', '1');
    expect(err.name).toBe('NotFoundError');
  });
});

describe('ValidationError', () => {
  it('is an instance of Error', () => {
    const err = new ValidationError('Invalid input', { field: 'name' });
    expect(err).toBeInstanceOf(Error);
  });

  it('has a details property', () => {
    const details = { field: 'name', issue: 'required' };
    const err = new ValidationError('Invalid input', details);
    expect(err.details).toEqual(details);
  });

  it('has name set to ValidationError', () => {
    const err = new ValidationError('Bad', null);
    expect(err.name).toBe('ValidationError');
  });
});

describe('PermissionDeniedError', () => {
  it('is an instance of Error', () => {
    const err = new PermissionDeniedError();
    expect(err).toBeInstanceOf(Error);
  });

  it('has a default message', () => {
    const err = new PermissionDeniedError();
    expect(err.message).toBe('Permission denied');
  });

  it('accepts a custom message', () => {
    const err = new PermissionDeniedError('Cannot delete');
    expect(err.message).toBe('Cannot delete');
  });

  it('has name set to PermissionDeniedError', () => {
    const err = new PermissionDeniedError();
    expect(err.name).toBe('PermissionDeniedError');
  });
});

describe('ToolValidationError', () => {
  it('is an instance of Error', () => {
    const err = new ToolValidationError('my_tool', ['missing field "x"']);
    expect(err).toBeInstanceOf(Error);
  });

  it('includes tool name and details in message', () => {
    const err = new ToolValidationError('my_tool', ['missing "x"', 'wrong type "y"']);
    expect(err.message).toContain('my_tool');
    expect(err.message).toContain('missing "x"');
    expect(err.message).toContain('wrong type "y"');
  });

  it('exposes toolName and details properties', () => {
    const details = ['error one', 'error two'];
    const err = new ToolValidationError('calc', details);
    expect(err.toolName).toBe('calc');
    expect(err.details).toEqual(details);
  });

  it('has name set to ToolValidationError', () => {
    const err = new ToolValidationError('t', []);
    expect(err.name).toBe('ToolValidationError');
  });
});

describe('ToolPermissionDeniedError', () => {
  it('is an instance of Error', () => {
    const err = new ToolPermissionDeniedError('my_tool', ['execute'], ['read']);
    expect(err).toBeInstanceOf(Error);
  });

  it('includes tool name and permissions in message', () => {
    const err = new ToolPermissionDeniedError('http_fetch', ['execute', 'write'], ['read']);
    expect(err.message).toContain('http_fetch');
    expect(err.message).toContain('execute');
    expect(err.message).toContain('write');
    expect(err.message).toContain('read');
  });

  it('exposes required and granted properties', () => {
    const err = new ToolPermissionDeniedError('t', ['execute'], ['read', 'write']);
    expect(err.required).toEqual(['execute']);
    expect(err.granted).toEqual(['read', 'write']);
  });

  it('has name set to ToolPermissionDeniedError', () => {
    const err = new ToolPermissionDeniedError('t', [], []);
    expect(err.name).toBe('ToolPermissionDeniedError');
  });
});

describe('TokenBudgetExhaustedError', () => {
  it('is an instance of Error', () => {
    const err = new TokenBudgetExhaustedError(10000, 12000);
    expect(err).toBeInstanceOf(Error);
  });

  it('includes budget and usage in message', () => {
    const err = new TokenBudgetExhaustedError(10000, 12000);
    expect(err.message).toContain('12000');
    expect(err.message).toContain('10000');
  });

  it('exposes budgetTokens and usedTokens properties', () => {
    const err = new TokenBudgetExhaustedError(5000, 6000);
    expect(err.budgetTokens).toBe(5000);
    expect(err.usedTokens).toBe(6000);
  });

  it('has name set to TokenBudgetExhaustedError', () => {
    const err = new TokenBudgetExhaustedError(0, 0);
    expect(err.name).toBe('TokenBudgetExhaustedError');
  });
});
