import { api } from './api';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Mobile money is asynchronous: the member approves a prompt on their phone. This polls the
// server (which asks MTN) until the payment succeeds or fails, for up to two minutes.
export async function waitForPayment(groupId, payment, { timeoutMs = 120000, onWaiting } = {}) {
  let current = payment;
  const started = Date.now();
  while (current.status === 'pending') {
    if (Date.now() - started > timeoutMs) return current;
    onWaiting?.(current);
    await sleep(3000);
    current = (await api.get(`/groups/${groupId}/money/payments/${current.id}`)).data.payment;
  }
  return current;
}

export const paymentOutcome = (payment, doneText) => {
  if (payment.status === 'successful') return { title: 'Done', message: doneText };
  if (payment.status === 'failed') {
    return {
      title: 'Payment not completed',
      message: payment.reason || 'The payment was declined.',
    };
  }
  return {
    title: 'Still waiting',
    message: 'MTN has not confirmed yet. Your balance will update automatically when it does.',
  };
};
