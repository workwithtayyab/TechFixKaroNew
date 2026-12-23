import { toast as sonnerToast, type ToastT } from 'sonner';

type ToastProps = {
  title?: string;
  description?: string;
  variant?: 'default' | 'destructive' | 'success';
};

export function useToast() {
  return {
    toast: ({ title, description, variant = 'default' }: ToastProps) => {
      const message = description || title || '';
      const options: Parameters<typeof sonnerToast>[1] = {
        description,
      };

      if (variant === 'destructive') {
        return sonnerToast.error(title || 'Error', options);
      }
      if (variant === 'success') {
        return sonnerToast.success(title || 'Success', options);
      }
      return sonnerToast(message, options);
    },
    dismiss: sonnerToast.dismiss,
  };
}

export type { ToastProps };