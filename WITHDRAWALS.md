# PaisaX withdrawal operations

Run `npm run migrate` before deploying the updated application. The migration is additive and creates the withdrawal audit and session tables. After deployment, users and admins sign in again to receive database-backed sessions. Set a private `ADMIN_PASSWORD` in the deployment environment.

The merchant Pay-Out API requires a bank account number, IFSC, beneficiary name and Indian mobile number. The live withdrawal form offers bank transfers. The API defines success as state 1, failure as states 2 and 4, reversal as state 5, and all other states are held pending.

## Review a request

1. A withdrawal request reserves the full amount in the selected wallet. It stays pending with `dispatch_state = AWAITING_APPROVAL`. The request stores the destination and the net amount after fees. Changing the saved bank later only affects future requests.
2. In **Admin → Withdrawals → Needs approval**, verify the beneficiary, account, IFSC and net amount. **Confirm & send** prompts for confirmation and then starts a real AeroPay transfer. **Reject & refund** releases the full reservation, including the fee. Only the first decision takes effect.
3. Approval moves the request to `APPROVED`. The payout worker claims it once as `ATTEMPTED`. A verified gateway result determines the final status. A confirmed failure or reversal releases the full amount.

When payouts are paused or test mode is on, users can still request withdrawals. The form warns them about the hold. Admins can reject requests during the pause. Enabling payouts does not approve waiting requests.

## Deployment

| Variable | Value |
| --- | --- |
| `AEROPAY_BASE_URL`, `AEROPAY_MERCHANT_ID`, `AEROPAY_API_KEY` | Existing AeroPay configuration |
| `NEXT_PUBLIC_APP_URL` | Public HTTPS origin |
| `CRON_SECRET` | A deployment secret for the reconciliation endpoint |
| `AEROPAY_PAYOUT_ENABLED` | Set to `true` after verifying the scheduler |

Register `https://www.paisax.in/api/payment/webhook` as the payout callback under Developer in the merchant portal. Schedule a server-side GET to `/api/cron/withdrawals` every minute with `Authorization: Bearer <CRON_SECRET>`. The scheduler recovers approved requests if dispatch was interrupted, queries attempted payouts using the original merchant order number and rechecks successful payouts daily for bank reversals. With `PAYMENT_TEST_MODE=true`, the app blocks actual payout submissions.

Stop old automatic dispatch workers before switching versions. Existing unsent `QUEUED` requests now require admin approval. Earlier manual records without a dispatch state remain read-only. No additional columns are required if `scripts/withdrawals.sql` has already been applied.

An ambiguous submission remains pending and is queried using the same order number. Only the provider's documented order-not-found response can release a reservation for an unconfirmed, uncreated payout. If the provider returns order-not-found after previously accepting or confirming that order exists, reconcile it in the merchant portal. Earlier manual withdrawals require statement or gateway reconciliation and are outside automatic dispatch. Query and webhook results and wallet releases are recorded in `withdrawal_events`.

Run `npm run test:withdrawals` for the local approval, payout status and amount checks.
