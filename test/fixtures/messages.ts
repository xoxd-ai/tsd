/** A small source catalogue for the tests: plain, placeholder, plural and link-in-sentence messages. */
export const en = {
	'nav.home': 'Home',
	'nav.about': 'About',
	'common.asOf': 'As of {date}',
	'common.search': 'Search',
	'card.units': { one: '{count} unit', other: '{count} units' },
	'error.whereNext': 'Try {search}, or go back to the {home}.',
	'draft.label': 'machine draft, review pending',
} as const;

export const fr = {
	'nav.home': 'Accueil',
	'common.asOf': 'Au {date}',
	'card.units': { one: '{count} logement', other: '{count} logements' },
	'error.whereNext': 'Essayez {search}, ou revenez à l’{home}.',
	'draft.label': 'brouillon automatique, relecture en attente',
} as const;

export const pt = {
	'card.units': { one: '{count} habitação', other: '{count} habitações' },
} as const;

export const ar = {
	'nav.home': 'الرئيسية',
	'common.asOf': 'بتاريخ {date}',
	'card.units': {
		zero: 'لا توجد وحدات سكنية',
		one: 'وحدة سكنية واحدة',
		two: 'وحدتان سكنيتان',
		few: '{count} وحدات سكنية',
		many: '{count} وحدة سكنية',
		other: '{count} وحدة سكنية',
	},
} as const;

export const es = {
	'nav.home': 'Inicio',
} as const;
