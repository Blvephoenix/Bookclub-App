import assert from 'node:assert/strict'
import { test } from 'node:test'
import { onlyBlockedByOrg } from './only-blocked-by-org.mjs'

const refused = (name) => `Failed to set the IAM Policy on the Service projects/p/locations/us-central1/services/${name}`
const list = (...names) => ['Functions deploy had errors with the following functions:', ...names.map((name) => `\t${name}(us-central1)`)]

test('accepts one or several functions that were only refused public access', () => {
  // With one function Firebase words its closing error differently than with several.
  assert.equal(onlyBlockedByOrg([refused('mergeperson'), ...list('mergePerson'), 'Unable to set the invoker for the IAM policy on the following functions:', '\tmergePerson(us-central1)', 'Error: There was an error deploying functions'].join('\n')), true)
  assert.equal(onlyBlockedByOrg([refused('a'), refused('bcd'), ...list('a', 'bCd'), '', 'Error: There was an error deploying functions:'].join('\n')), true)
  assert.equal(onlyBlockedByOrg(`\u001b[31m${refused('a')}\u001b[39m\n${list('a').join('\n')}`), true)
})

test('refuses anything else', () => {
  assert.equal(onlyBlockedByOrg([refused('a'), ...list('a', 'b')].join('\n')), false, 'b failed for another reason')
  assert.equal(onlyBlockedByOrg('Error: Failed to load function definition from source'), false)
  assert.equal(onlyBlockedByOrg(refused('a')), false, 'no list of failures means something unexpected happened')
  assert.equal(onlyBlockedByOrg(''), false)
})
