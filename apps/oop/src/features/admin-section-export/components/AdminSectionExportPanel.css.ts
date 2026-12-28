import { tokens } from '@aics/design-system';
import { style } from '@vanilla-extract/css';

export const panel = style({
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.spacing[4],
});

export const heading = style({
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.spacing[1],
});

export const context = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.spacing[2],
});

export const itemGrid = style({
  display: 'grid',
  gap: tokens.spacing[3],
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  '@media': {
    '(max-width: 720px)': { gridTemplateColumns: '1fr' },
  },
});

export const contentLayout = style({
  display: 'grid',
  gap: tokens.spacing[4],
  gridTemplateColumns: 'minmax(0, 1fr) 280px',
  alignItems: 'start',
  '@media': {
    '(max-width: 1050px)': { gridTemplateColumns: '1fr' },
  },
});

export const groupHeader = style({
  alignItems: 'center',
  display: 'flex',
  justifyContent: 'space-between',
  marginBottom: tokens.spacing[3],
});

export const summary = style({
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.spacing[3],
});

export const summaryGroup = style({
  borderTop: '1px solid var(--color-border)',
  paddingTop: tokens.spacing[3],
});

export const summaryItems = style({
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.spacing[1],
  listStyle: 'none',
  margin: 0,
  padding: 0,
});

export const downloadError = style({
  background: 'var(--color-background-muted)',
  border: '1px solid var(--color-border-emphasized)',
  borderRadius: tokens.radius.element,
  flexBasis: '100%',
  padding: tokens.spacing[3],
});

export const header = style({
  alignItems: 'flex-start',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.spacing[3],
  justifyContent: 'space-between',
});

export const actions = style({
  alignItems: 'center',
  background: tokens.color.background.body,
  borderTop: '1px solid var(--color-border)',
  bottom: 0,
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.spacing[3],
  justifyContent: 'flex-end',
  padding: `${tokens.spacing[3]} 0`,
  position: 'sticky',
  zIndex: 2,
  '@media': {
    '(max-width: 720px)': {
      alignItems: 'stretch',
      flexDirection: 'column',
    },
  },
});
