import { describe, expect, it } from 'vitest'
import { repeatOptions, repeatStarts, shiftEnd } from './recurrence'

describe('repeating gatherings', () => {
  it('describes the choices for the chosen day', () => {
    expect(repeatOptions('2027-01-10T15:00').map((option) => option.label)).toEqual([
      'Doesn’t repeat', 'Every week on Sunday', 'Every other Sunday', 'Every month on the 2nd Sunday', 'Every month on the 10th',
    ])
    expect(repeatOptions('2027-01-31T15:00').at(-2)?.label).toBe('Every month on the last Sunday')
    expect(repeatOptions('')).toHaveLength(1)
  })
  it('steps by weeks', () => {
    expect(repeatStarts('2026-12-27T15:00', 'weekly', 3)).toEqual(['2026-12-27T15:00', '2027-01-03T15:00', '2027-01-10T15:00'])
    expect(repeatStarts('2026-12-27T15:00', 'biweekly', 2)).toEqual(['2026-12-27T15:00', '2027-01-10T15:00'])
  })
  it('keeps the same weekday of the month, including the last one', () => {
    expect(repeatStarts('2027-01-10T15:00', 'monthlyWeekday', 4)).toEqual(['2027-01-10T15:00', '2027-02-14T15:00', '2027-03-14T15:00', '2027-04-11T15:00'])
    expect(repeatStarts('2027-01-31T18:30', 'monthlyWeekday', 3)).toEqual(['2027-01-31T18:30', '2027-02-28T18:30', '2027-03-28T18:30'])
  })
  it('uses the last day when a month is too short, and crosses the year', () => {
    expect(repeatStarts('2027-12-31T09:00', 'monthlyDate', 3)).toEqual(['2027-12-31T09:00', '2028-01-31T09:00', '2028-02-29T09:00'])
  })
  it('limits how many are made', () => {
    expect(repeatStarts('2027-01-10T15:00', 'weekly', 500)).toHaveLength(12)
    expect(repeatStarts('2027-01-10T15:00', 'none', 5)).toEqual(['2027-01-10T15:00'])
  })
  it('moves the end along with the start, past midnight too', () => {
    expect(shiftEnd('2027-01-11T00:30', '2027-01-10T22:00', '2027-02-14T22:00')).toBe('2027-02-15T00:30')
  })
})
