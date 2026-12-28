/** Envio pelo Resend. O remetente precisa ser de um domínio verificado lá. */
export function resendPasswordReset(apiKey: string, from: string) {
  return async (to: string, url: string) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from,
        to,
        subject: "Redefinir senha do Tira Time",
        text: `Para criar uma nova senha, abra este link em até 1 hora:\n\n${url}\n\nSe você não pediu, ignore este email. Sua senha continua a mesma.`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Resend respondeu ${response.status}`);
  };
}
