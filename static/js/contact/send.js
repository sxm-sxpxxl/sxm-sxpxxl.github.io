// Stand-in for sending a report: nothing leaves the page. Plan 3 replaces it with the request to the Worker.
export async function sendReport(payload) {
  console.warn('persona: the contact form does not send yet (plan 3)');
  await new Promise((resolve) => setTimeout(resolve, 300));
}
