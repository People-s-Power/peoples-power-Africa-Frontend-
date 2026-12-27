import { useState, useEffect } from 'react';
import { MessagingTabs } from './messagingTab';
import { FACEBOOK_APP_ID, FACEBOOK_CONFIGURATION_ID, HTTP_URI, TOKEN_NAME, TWILIO_SOLUTION_ID } from '@/utils/constants';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Phone, MessageSquare, CheckCircle2, XCircle } from 'lucide-react';
import WhatsAppTwilioNumberConnect from './whatsapp/whatsapp-twilio-number-connect';
import { useRecoilValue } from 'recoil';
import { UserAtom } from '@/atoms/UserAtom';
import cookie from 'js-cookie';

declare global {
  interface Window {
    fbAsyncInit: () => void;
    FB: any;
  }
}

interface WhatsAppInitComponentProps {
  orgId?: string
  showTabs?: boolean
}

export default function WhatsAppInitComponent({ orgId, showTabs = true }: WhatsAppInitComponentProps) {
  const [step, setStep] = useState<'phone' | 'connecting' | 'connected' | 'testing'>('phone');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [connectionData, setConnectionData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState<'facebook' | 'twilio-number'>('facebook');
  useEffect(() => {
    const embeddedSignupListener = (event: MessageEvent) => {
      if (!event.origin.endsWith('facebook.com')) return;

      try {
        const data = JSON.parse(event.data);
        if (data.type === 'WA_EMBEDDED_SIGNUP') {
          if (data.event === 'FINISH' || data.event === 'FINISH_ONLY_WABA') {
            const { phone_number_id, waba_id } = data.data;
            console.log('Phone number ID:', phone_number_id, 'WABA ID:', waba_id);
            handleEmbeddedSignupComplete(phone_number_id, waba_id);
          } else if (data.event === 'CANCEL') {
            const { current_step } = data.data;
            console.warn('User cancelled at step:', current_step);
            setError('Signup process was cancelled');
            setIsProcessing(false);
          } else if (data.event === 'ERROR') {
            const { error_message } = data.data;
            console.error('Embedded signup error:', error_message);
            setError(error_message || 'An error occurred during signup');
            setIsProcessing(false);
          }
        }
      } catch (err) {
        console.log('Non-JSON response:', event.data);
      }
    };

    window.addEventListener('message', embeddedSignupListener);

    return () => {
      window.removeEventListener('message', embeddedSignupListener);
    };
  }, [phoneNumber, displayName]);

  const initFacebookSDK = () => {
    return new Promise<void>((resolve) => {
      if (window.FB) {
        resolve();
        return;
      }

      window.fbAsyncInit = function() {
        window.FB.init({
          appId: FACEBOOK_APP_ID,
          cookie: true,
          xfbml: true,
          version: 'v21.0'
        });
        resolve();
      };

      const script = document.createElement('script');
      script.id = 'facebook-jssdk';
      script.src = 'https://connect.facebook.net/en_US/sdk.js';
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      document.body.appendChild(script);
    });
  };

  const launchWhatsAppSignup = async () => {
    if (!phoneNumber || !displayName) {
      setError('Please provide both phone number and display name');
      return;
    }

    if (!phoneNumber.match(/^\+[1-9]\d{1,14}$/)) {
      setError('Phone number must be in E.164 format (e.g., +1234567890)');
      return;
    }

    setIsProcessing(true);
    setError(null);
    setStep('connecting');

    try {
      await initFacebookSDK();

      window.FB.login(
        function(response: any) {
          if (!response.authResponse) {
            setError('User cancelled login or did not fully authorize');
            setIsProcessing(false);
            setStep('phone');
          }
        },
        {
          config_id: FACEBOOK_CONFIGURATION_ID,
          auth_type: 'rerequest',
          response_type: 'code',
          override_default_response_type: true,
          extras: {
            sessionInfoVersion: 3,
            setup: {
              solutionID: TWILIO_SOLUTION_ID
            }
          }
        }
      );
    } catch (err) {
      console.error('Error launching signup:', err);
      setError('Failed to initialize WhatsApp signup');
      setIsProcessing(false);
      setStep('phone');
    }
  };

  const handleEmbeddedSignupComplete = async (phone_number_id: string, waba_id: string) => {
    try {
      if (!orgId) {
        setError('Organization context is required to register a sender');
        setStep('phone');
        setIsProcessing(false);
        return;
      }

      const token = cookie.get(TOKEN_NAME);
      if (!token) {
        setError('Your session has expired. Please sign in again and retry.');
        setStep('phone');
        return;
      }
      const response = await fetch(`${HTTP_URI}/whatsapp/register-sender`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orgId,
          organizationId: orgId,
          phoneNumber,
          displayName,
          wabaId: waba_id,
          phoneNumberId: phone_number_id,
        })
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setConnectionData({
          senderId: data.senderId,
          phoneNumber: data.phoneNumber,
          status: data.status,
          subaccountSid: data.subaccountSid
        });
        setStep('connected');
      } else {
        setError(data?.message || data?.error || 'Failed to register WhatsApp sender');
        setStep('phone');
      }
    } catch (err) {
      console.error('Error registering sender:', err);
      setError('An error occurred while registering your WhatsApp account');
      setStep('phone');
    } finally {
      setIsProcessing(false);
    }
  };

//   const manualTrigger = () => {

//     setIsProcessing(true);
//     setError(null);
//     setStep('connecting');

//     // handleEmbeddedSignupComplete("952439294618415", "1753969931967345")
//     handleEmbeddedSignupComplete("907025229166554", "4270848953244683")
//   }

  return (
    <div className={showTabs ? "min-h-screen bg-background" : "h-full min-h-0 bg-background"}>
      {showTabs ? <MessagingTabs enableExternalChannels orgIdForExternalChannels={orgId} /> : null}
      <main className={showTabs ? "p-6" : "h-full min-h-0 p-4"}>
        <div className="max-w-2xl mx-auto space-y-6">

          {step === 'phone' && (
            <>
              <div className="flex gap-2">
                    <Button
                      variant={connectMode === 'facebook' ? 'default' : 'outline'}
                      onClick={() => setConnectMode('facebook')}
                      className="flex-1"
                    >
                      Bring your own number
                    </Button>
                    <Button
                      variant={connectMode === 'twilio-number' ? 'default' : 'outline'}
                      onClick={() => setConnectMode('twilio-number')}
                      className="flex-1"
                    >
                      Use a Number I own
                    </Button>
                  </div>
                  {connectMode === 'facebook' ? (
                <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Phone className="w-5 h-5" />
                  Connect WhatsApp Business Account
                </CardTitle>
                <CardDescription>
                  Enter your phone number and business display name to connect your WhatsApp Business Account
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="phoneNumber">Phone Number (E.164 format)</Label>
                  <Input
                    id="phoneNumber"
                    type="tel"
                    placeholder="+1234567890"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Must include country code (e.g., +1 for US, +44 for UK)
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="displayName">WhatsApp Display Name</Label>
                  <Input
                    id="displayName"
                    type="text"
                    placeholder="My Business"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    This will be shown to your customers on WhatsApp
                  </p>
                </div>

                {error && (
                  <Alert variant="destructive">
                    <XCircle className="h-4 w-4" />
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}

                <Button
                  onClick={launchWhatsAppSignup}
                //   onClick={manualTrigger}
                  disabled={isProcessing || !phoneNumber || !displayName}
                  className="w-full"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Connecting...
                    </>
                  ) : (
                    'Login with Facebook'
                  )}
                </Button>
              </CardContent>
                </Card>
                ) : (
                  orgId && <WhatsAppTwilioNumberConnect orgId={orgId} />
                )}
            </>
          )}

          {step === 'connecting' && (
            <Card>
              <CardContent className="pt-6">
                <div className="flex flex-col items-center justify-center py-8 space-y-4">
                  <Loader2 className="h-12 w-12 animate-spin text-primary" />
                  <div className="text-center">
                    <h3 className="text-lg font-semibold">Registering WhatsApp Sender</h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      Please wait while we set up your WhatsApp Business Account...
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {step === 'connected' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-green-500" />
                  WhatsApp Connected Successfully
                </CardTitle>
                <CardDescription>
                  Your WhatsApp Business Account is being activated
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Alert>
                  <AlertDescription>
                    <div className="space-y-2">
                      <p><strong>Phone Number:</strong> {connectionData?.phoneNumber}</p>
                      <p><strong>Status:</strong> {connectionData?.status}</p>
                      <p><strong>Sender ID:</strong> {connectionData?.senderId}</p>
                    </div>
                  </AlertDescription>
                </Alert>
              </CardContent>
            </Card>
          )}
        </div>
      </main>
    </div>
  );
}
