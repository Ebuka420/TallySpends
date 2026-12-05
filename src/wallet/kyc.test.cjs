const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { values } = require('../testStorage.cjs');

require.extensions['.ts'] = (module, filename) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
    filename
  );

const {
  validateBvn,
  validateKycSubmission,
  extractKycErrorCode,
  kycErrorMessage,
  decodeKycStatus,
  decodeKycSession,
  kycApi,
  KycServiceError,
} = require('./kyc.ts');

beforeEach(() => values.clear());

test('BVN validation strictly requires exactly 11 numeric digits', () => {
  assert.equal(validateBvn('12345678901'), true);
  assert.equal(validateBvn('00000000000'), true);
  assert.equal(validateBvn('99999999999'), true);

  // Rejections
  assert.equal(validateBvn(''), false);
  assert.equal(validateBvn('1234567890'), false); // 10 digits
  assert.equal(validateBvn('123456789012'), false); // 12 digits
  assert.equal(validateBvn('12345abc901'), false); // letters
  assert.equal(validateBvn('12345 678901'), false); // internal space
  assert.equal(validateBvn(null), false);
  assert.equal(validateBvn(undefined), false);
});

test('validateKycSubmission enforces mandatory fields without persisting BVN', () => {
  const valid = {
    bvn: '12345678901',
    addressLine1: '12 Marina Street',
    city: 'Lagos',
    state: 'Lagos',
  };
  assert.doesNotThrow(() => validateKycSubmission(valid));

  assert.throws(() => validateKycSubmission({ ...valid, bvn: '123' }), /11 digits/i);
  assert.throws(() => validateKycSubmission({ ...valid, addressLine1: '' }), /address/i);
  assert.throws(() => validateKycSubmission({ ...valid, city: '  ' }), /city/i);
  assert.throws(() => validateKycSubmission({ ...valid, state: '' }), /state/i);
  assert.throws(() => validateKycSubmission({ ...valid, phoneNumber: 'abc' }), /phone/i);
});

test('extractKycErrorCode handles all documented error codes and HTTP statuses', () => {
  assert.equal(extractKycErrorCode({ code: 'identity_not_verified' }, 400), 'identity_not_verified');
  assert.equal(extractKycErrorCode({ code: 'email_not_verified' }, 400), 'email_not_verified');
  assert.equal(extractKycErrorCode({ error: 'underage' }, 400), 'underage');
  assert.equal(extractKycErrorCode({ detail: 'bvn_mismatch' }, 400), 'bvn_mismatch');
  assert.equal(extractKycErrorCode({ message: 'phone_required' }, 400), 'phone_required');
  assert.equal(extractKycErrorCode('details_rejected', 400), 'details_rejected');
  assert.equal(extractKycErrorCode({ status: 'already_verified' }, 400), 'already_verified');
  assert.equal(extractKycErrorCode({ code: 'under_review' }, 400), 'under_review');
  assert.equal(extractKycErrorCode({ code: 'verification_unavailable' }, 503), 'verification_unavailable');
  assert.equal(extractKycErrorCode({ code: 'bvn_mismatch', message: 'Phone number already linked to another TallySpends wallet.' }, 400), 'bvn_mismatch');
  assert.equal(extractKycErrorCode({ code: 'provider_rejected', message: 'Phone number already linked to another TallySpends wallet.' }, 400), 'unknown_error');
  assert.equal(extractKycErrorCode(null, 409), 'conflict');
  assert.equal(extractKycErrorCode(null, 429), 'too_many_requests');
});

test('kycErrorMessage produces user-safe, non-leaking guidance', () => {
  assert.match(kycErrorMessage('identity_not_verified'), /identity/i);
  assert.match(kycErrorMessage('underage'), /18 years/i);
  assert.match(kycErrorMessage('bvn_mismatch'), /BVN/i);
  assert.match(kycErrorMessage('too_many_requests'), /too many/i);
  assert.match(kycErrorMessage('conflict'), /already in progress/i);
});

test('decodeKycStatus correctly accepts all authoritative next steps', () => {
  const steps = [
    'verify_email',
    'verify_identity',
    'under_review',
    'submit_details',
    'opening_account',
    'done',
  ];

  for (const step of steps) {
    const decoded = decodeKycStatus({
      nextStep: step,
      status: 'active',
      verifiedFirstName: 'Ada',
      verifiedLastName: 'Lovelace',
      email: 'ada@example.com',
    });
    assert.equal(decoded.nextStep, step);
    assert.equal(decoded.verifiedFirstName, 'Ada');
    assert.equal(decoded.verifiedLastName, 'Lovelace');
  }

  assert.throws(() => decodeKycStatus({ nextStep: 'invalid_step' }));
  assert.throws(() => decodeKycStatus(null));
});

test('decodeKycStatus preserves conditional phone requirements', () => {
  const decoded = decodeKycStatus({
    nextStep: 'submit_details',
    status: 'pending',
    needsPhone: true,
  });
  assert.equal(decoded.needsPhone, true);
});

test('decodeKycStatus exposes only backend-authoritative identity conflict resolution', () => {
  assert.equal(decodeKycStatus({ nextStep: 'submit_details' }).identityConflictResolved, false);
  assert.equal(decodeKycStatus({ nextStep: 'submit_details', identity_conflict_resolved: true }).identityConflictResolved, true);
  assert.match(kycErrorMessage('status_check_timeout'), /couldn't confirm/i);
});

test('decodeKycSession verifies Dojah widget session parameters', () => {
  const session = decodeKycSession({
    widgetId: 'dojah-widget-123',
    referenceId: 'ref-456',
    email: 'user@tallyspends.com',
    appId: 'app-789',
    publicKey: 'pk-sandbox',
  });
  assert.equal(session.widgetId, 'dojah-widget-123');
  assert.equal(session.referenceId, 'ref-456');
  assert.equal(session.email, 'user@tallyspends.com');

  assert.throws(() => decodeKycSession({ widgetId: '' }));
  assert.throws(() => decodeKycSession({ referenceId: '' }));
  assert.throws(() => decodeKycSession(null));
});

test('kycApi.getStatus fetches and returns the decoded nextStep', async () => {
  const mockRequest = async (path) => {
    assert.equal(path, '/api/wallet/kyc');
    return {
      status: 200,
      data: {
        nextStep: 'verify_identity',
        status: 'pending',
        email: 'tester@example.com',
      },
    };
  };

  const status = await kycApi.getStatus(mockRequest);
  assert.equal(status.nextStep, 'verify_identity');
  assert.equal(status.email, 'tester@example.com');
});

test('kycApi.createSession posts to session endpoint and returns widget configuration', async () => {
  const mockRequest = async (path, init) => {
    assert.equal(path, '/api/wallet/kyc/session');
    assert.equal(init.method, 'POST');
    return {
      status: 200,
      data: {
        widgetId: 'widget-abc',
        referenceId: 'ref-xyz',
        email: 'user@domain.com',
      },
    };
  };

  const session = await kycApi.createSession(mockRequest);
  assert.equal(session.widgetId, 'widget-abc');
  assert.equal(session.referenceId, 'ref-xyz');
});

test('KYC diagnostics capture status and safe machine codes without session or identity data', async () => {
  const entries = [];
  const originalInfo = console.info;
  console.info = (...args) => entries.push(args.join(' '));
  try {
    await kycApi.createSession(async path => {
      assert.equal(path, '/api/wallet/kyc/session');
      return {
        status: 200,
        data: {
          widgetId: 'private-widget-id',
          referenceId: 'private-reference-id',
          publicKey: 'private-public-key',
          email: 'private@example.com',
        },
      };
    });
    const pending = await kycApi.getStatus(async () => ({
      status: 200,
      data: { nextStep: 'verify_identity', status: 'pending' },
    }));
    assert.equal(pending.nextStep, 'verify_identity');
    await assert.rejects(
      kycApi.getStatus(async () => ({
        status: 503,
        data: { code: 'dojah_unavailable', message: 'private@example.com' },
      })),
      error => error instanceof KycServiceError && error.status === 503,
    );
  } finally {
    console.info = originalInfo;
  }
  const diagnostics = entries.join('\n');
  assert.match(diagnostics, /"httpStatus":200/);
  assert.match(diagnostics, /"nextStep":"verify_identity"/);
  assert.match(diagnostics, /"machineCode":"dojah_unavailable"/);
  for (const privateValue of ['private-widget-id', 'private-reference-id', 'private-public-key', 'private@example.com']) {
    assert.equal(diagnostics.includes(privateValue), false);
  }
});

test('kycApi.submitDetails handles 202 Accepted as opening_account', async () => {
  const mockRequest = async (path, init) => {
    assert.equal(path, '/api/wallet/kyc');
    assert.equal(init.method, 'POST');
    const body = JSON.parse(init.body);
    assert.equal(body.bvn, '12345678901');
    assert.equal(body.addressLine1, '10 Broad Street');
    return {
      status: 202,
      data: { message: 'Account creation in progress.' },
    };
  };

  const res = await kycApi.submitDetails(
    {
      bvn: '12345678901',
      addressLine1: '10 Broad Street',
      city: 'Lagos',
      state: 'Lagos',
    },
    mockRequest
  );

  assert.equal(res.nextStep, 'opening_account');
  assert.equal(res.status, 'opening_account');
});

test('each KYC submission serializes the latest BVN without retaining prior form data', async () => {
  const submittedBvns = [];
  const mockRequest = async (path, init) => {
    assert.equal(path, '/api/wallet/kyc');
    submittedBvns.push(JSON.parse(init.body).bvn);
    return { status: 202, data: { message: 'Account creation in progress.' } };
  };
  const details = {
    bvn: '12345678901',
    addressLine1: '10 Broad Street',
    city: 'Lagos',
    state: 'Lagos',
  };

  await kycApi.submitDetails(details, mockRequest);
  await kycApi.submitDetails({ ...details, bvn: '10987654321' }, mockRequest);

  assert.deepEqual(submittedBvns, ['12345678901', '10987654321']);
});

test('kycApi.getAccount decodes dedicated account on 200 and returns null on 202/404', async () => {
  // 404 returns null
  assert.equal(await kycApi.getAccount(async () => ({ status: 404, data: null })), null);

  // 202 returns null (still in progress)
  assert.equal(await kycApi.getAccount(async () => ({ status: 202, data: null })), null);

  // 200 returns verified WalletAccount
  const acc = await kycApi.getAccount(async () => ({
    status: 200,
    data: {
      accountNumber: '0123456789',
      accountName: 'Ada Lovelace',
      bankName: 'TallySpends Sandbox Bank',
      status: 'Active',
    },
  }));
  assert.equal(acc.accountNumber, '0123456789');
  assert.equal(acc.accountName, 'Ada Lovelace');
});

test('kycApi errors wrap machine-readable codes and statuses', async () => {
  const mockRequest = async () => ({
    status: 400,
    data: { code: 'bvn_mismatch', message: 'BVN names do not match.' },
  });

  test('duplicate BVN details_rejected preserves the exact backend message', async () => {
    const mockRequest = async () => ({
      status: 400,
      data: {
        code: 'details_rejected',
        message: 'This BVN is already linked to another TallySpends wallet',
      },
    });
    await assert.rejects(
      () => kycApi.submitDetails({
        bvn: '12345678901',
        addressLine1: '10 Broad Street',
        city: 'Lagos',
        state: 'Lagos',
      }, mockRequest),
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.code, 'duplicate_bvn');
        assert.equal(err.message, 'This BVN is already linked to another TallySpends wallet');
        return true;
      }
    );
  });

  test('KYC maps only confirmed duplicate identity responses to support recovery', async () => {
    const duplicatePhone = async () => ({
      status: 400,
      data: {
        code: 'details_rejected',
        message: "The phone number on your BVN is already linked to another TallySpends wallet. Contact support and we'll help you finish.",
      },
    });
    await assert.rejects(
      () => kycApi.submitDetails({
        bvn: '12345678901',
        addressLine1: '10 Broad Street',
        city: 'Lagos',
        state: 'Lagos',
      }, duplicatePhone),
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.code, 'duplicate_phone_number');
        assert.match(err.message, /already linked/i);
        return true;
      }
    );

    const mismatch = async () => ({
      status: 422,
      data: { code: 'bvn_mismatch', message: 'BVN names do not match.' },
    });
    await assert.rejects(
      () => kycApi.submitDetails({
        bvn: '12345678901',
        addressLine1: '10 Broad Street',
        city: 'Lagos',
        state: 'Lagos',
      }, mismatch),
      (err) => {
        assert.equal(err.status, 422);
        assert.equal(err.code, 'bvn_mismatch');
        assert.equal(err.message, 'The BVN provided does not match your verified identity details.');
        assert.doesNotMatch(err.message, /already linked/i);
        return true;
      }
    );
  });

  await assert.rejects(
    () => kycApi.getStatus(mockRequest),
    (err) => {
      assert.ok(err instanceof KycServiceError);
      assert.equal(err.status, 400);
      assert.equal(err.code, 'bvn_mismatch');
      assert.match(err.message, /bvn/i);
      return true;
    }
  );
});
