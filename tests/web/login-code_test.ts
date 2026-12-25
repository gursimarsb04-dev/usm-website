import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { CODE_MAX, CODE_MIN, codeDigits, sendErrorMessage } from '../../src/lib/login-code.ts';

Deno.test('an 8-digit code fits, spaces and all; 6 digits still pass', () => {
  const ok = new RegExp(`^[0-9]{${CODE_MIN},${CODE_MAX}}$`);
  assertEquals([codeDigits(' 1234 5678 '), codeDigits('123456')], ['12345678', '123456']);
  assertEquals(['12345678', '123456', '12345'].map((c) => ok.test(c)), [true, true, false]);
});

Deno.test('a rate limit says so, and other failures keep their own message', () => {
  const limited = 'Too many sign-in emails this hour, try again later';
  assertStringIncludes(sendErrorMessage({ message: 'email rate limit exceeded', status: 429, code: 'over_email_send_rate_limit' }), limited);
  assertStringIncludes(sendErrorMessage({ message: 'x', status: 429 }), limited);
  assertStringIncludes(sendErrorMessage({ message: 'For security purposes, you can only request this after 42 seconds.', status: 429, code: 'over_email_send_rate_limit' }), 'Wait 42 seconds');
  assertStringIncludes(sendErrorMessage({ message: 'Signups not allowed for otp', status: 422 }), "couldn't find an account");
  assertStringIncludes(sendErrorMessage({ message: 'boom', status: 500 }), 'Something went wrong');
});
