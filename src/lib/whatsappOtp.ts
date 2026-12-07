export type OtpPurpose = 'REGISTER' | 'PASSWORD_RESET';

export interface OtpDispatchResult {
  deliveryMode: 'WHATSAPP_CLOUD' | 'SIMULATION';
  devCode?: string;
}

export function formatWhatsAppRecipient(rawPhone: string): string {
  const digits = rawPhone.replace(/[^0-9]/g, '');
  if (digits.length === 9 && digits.startsWith('6')) {
    return `237${digits}`;
  }
  return digits;
}

export function isWhatsAppCloudConfigured(): boolean {
  const token = (process.env.WHATSAPP_CLOUD_TOKEN ?? '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim();
  return token.length > 0 && phoneNumberId.length > 0;
}

export async function dispatchWhatsAppOtp(params: {
  phone: string;
  code: string;
  purpose: OtpPurpose;
}): Promise<OtpDispatchResult> {
  const token = (process.env.WHATSAPP_CLOUD_TOKEN ?? '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim();
  const templateName = (process.env.WHATSAPP_OTP_TEMPLATE_NAME ?? '').trim() || 'sopra_otp_code';

  if (!token || !phoneNumberId) {
    return {
      deliveryMode: 'SIMULATION',
      devCode: params.code,
    };
  }

  const recipient = formatWhatsAppRecipient(params.phone);
  if (recipient.length < 8) {
    throw new Error('INVALID_PHONE');
  }

  const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;

  const payload =
    templateName.toLowerCase() === 'text'
      ? {
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'text',
          text: {
            preview_url: false,
            body:
              params.purpose === 'PASSWORD_RESET'
                ? `SOPRA — Votre code de réinitialisation à usage unique est : ${params.code}. Valable 5 minutes.`
                : `SOPRA — Votre code de validation d'inscription est : ${params.code}. Valable 5 minutes.`,
          },
        }
      : {
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'template',
          template: {
            name: templateName,
            language: { code: 'fr' },
            components: [
              {
                type: 'body',
                parameters: [{ type: 'text', text: params.code }],
              },
              {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: params.code }],
              },
            ],
          },
        };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error('WhatsApp Cloud API error:', response.status, errText.slice(0, 300));
    throw new Error('WHATSAPP_DELIVERY_FAILED');
  }

  return {
    deliveryMode: 'WHATSAPP_CLOUD',
  };
}
