import { canTransition, RequestStatus } from './request-status';

const { PENDING, ACCEPTED, COMPLETED, CANCELLED } = RequestStatus;

describe('canTransition', () => {
  it.each([
    [PENDING, ACCEPTED],
    [PENDING, CANCELLED],
    [ACCEPTED, COMPLETED],
  ])('allows %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it.each([
    [PENDING, COMPLETED],
    [PENDING, PENDING],
    [ACCEPTED, CANCELLED],
    [ACCEPTED, PENDING],
    [COMPLETED, ACCEPTED],
    [COMPLETED, CANCELLED],
    [CANCELLED, ACCEPTED],
    [CANCELLED, PENDING],
  ])('rejects %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });
});
