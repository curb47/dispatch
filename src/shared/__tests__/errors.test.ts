import { describe, expect, it } from 'bun:test';
import { NotFoundError, ValidationError, PermissionDeniedError } from '../errors';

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
