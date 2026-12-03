import { createTheme } from '@mui/material/styles';

export const cureTheme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#087e8b', dark: '#066b76', light: '#dff3f4', contrastText: '#ffffff' },
    secondary: { main: '#244b63', dark: '#173447', light: '#e7eef2' },
    success: { main: '#287451', light: '#e6f4ed' },
    warning: { main: '#a86412', light: '#fff1dc' },
    error: { main: '#b33c38', light: '#fff0ee' },
    info: { main: '#2c6f96', light: '#e6f0f6' },
    background: { default: '#f2f5f6', paper: '#ffffff' },
    text: { primary: '#132a3a', secondary: '#526876', disabled: '#5b717c' },
    divider: '#d7e1e6',
  },
  shape: { borderRadius: 6 },
  typography: {
    fontFamily: '"Source Sans 3", "Segoe UI", sans-serif',
    h4: { fontSize: '1.75rem', lineHeight: 1.2, fontWeight: 680, letterSpacing: '-0.02em' },
    h5: { fontSize: '1.35rem', lineHeight: 1.25, fontWeight: 680, letterSpacing: '-0.015em' },
    h6: { fontSize: '1.05rem', lineHeight: 1.3, fontWeight: 680 },
    subtitle1: { fontWeight: 650 },
    subtitle2: { fontWeight: 650 },
    button: { fontWeight: 650, textTransform: 'none', letterSpacing: 0 },
    body1: { lineHeight: 1.55 },
    body2: { lineHeight: 1.5 },
    caption: { lineHeight: 1.4 },
  },
  components: {
    MuiButtonBase: {
      defaultProps: { disableRipple: true },
      styleOverrides: {
        root: {
          '&:focus-visible': { outline: '3px solid #087e8b', outlineOffset: 2 },
        },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { minHeight: 40, borderRadius: 6, paddingInline: 14 },
        contained: { boxShadow: 'none', '&:hover': { boxShadow: 'none' } },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: { borderColor: '#d7e1e6', borderRadius: 12, boxShadow: 'none', backgroundImage: 'none' },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: { border: 0, borderRadius: 12, boxShadow: '0 18px 48px rgba(19, 42, 58, .17)' },
      },
    },
    MuiDialogTitle: {
      styleOverrides: { root: { padding: '20px 24px 12px', fontSize: '1.25rem', fontWeight: 680 } },
    },
    MuiDialogActions: {
      styleOverrides: { root: { padding: '12px 24px 20px', gap: 8 } },
    },
    MuiTextField: {
      defaultProps: { size: 'small' },
    },
    MuiChip: {
      styleOverrides: { root: { borderRadius: 5, fontWeight: 620 } },
    },
    MuiTooltip: {
      defaultProps: { arrow: true, enterDelay: 500 },
      styleOverrides: { tooltip: { fontSize: '.75rem' } },
    },
  },
});
