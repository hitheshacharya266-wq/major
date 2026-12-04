import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import toast, { Toaster, useToasterStore } from 'react-hot-toast';

const MAX_VISIBLE_TOASTS = 2;

/**
 * Global ServiceHub toast container.
 * - Horizontally centred below the navbar (top: 80px) on desktop & mobile
 * - Outer container uses pointer-events: none so underlying buttons stay clickable
 * - Caps visible stack to 2 toasts and clears on route changes
 */
const ServiceHubToaster = () => {
    const { pathname } = useLocation();
    const { toasts } = useToasterStore();

    useEffect(() => {
        toasts
            .filter((t) => t.visible)
            .filter((_, index) => index >= MAX_VISIBLE_TOASTS)
            .forEach((t) => toast.dismiss(t.id));
    }, [toasts]);

    useEffect(() => {
        toast.dismiss();
    }, [pathname]);

    return (
        <Toaster
            position="top-center"
            gutter={8}
            containerStyle={{
                top: 80,
                left: 16,
                right: 16,
                pointerEvents: 'none',
                zIndex: 60
            }}
            toastOptions={{
                duration: 3000,
                style: {
                    background: '#ffffff',
                    color: '#0b1c30',
                    border: '1px solid #bcc9c8',
                    boxShadow: '0 12px 28px -10px rgba(0, 106, 105, 0.22)',
                    borderRadius: '16px',
                    fontSize: '13px',
                    fontWeight: '700',
                    fontFamily: 'Plus Jakarta Sans, sans-serif',
                    padding: '10px 16px',
                    maxWidth: 'min(92vw, 420px)',
                    pointerEvents: 'auto'
                },
                success: {
                    duration: 2800,
                    style: {
                        background: '#ffffff',
                        color: '#0b1c30',
                        border: '1px solid rgba(0, 108, 73, 0.35)',
                    },
                    iconTheme: {
                        primary: '#006c49',
                        secondary: '#ffffff',
                    },
                },
                error: {
                    duration: 3500,
                    style: {
                        background: '#ffffff',
                        color: '#0b1c30',
                        border: '1px solid rgba(220, 38, 38, 0.35)',
                    },
                    iconTheme: {
                        primary: '#dc2626',
                        secondary: '#ffffff',
                    },
                },
            }}
        />
    );
};

export default ServiceHubToaster;
