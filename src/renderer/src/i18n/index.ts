// src/renderer/src/i18n/index.ts

import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'

export const supportedLanguages = ['fa', 'ps', 'en'] as const

export type Language = (typeof supportedLanguages)[number]

export interface TranslationDictionary {
  [key: string]: string | TranslationDictionary
}

export type FeatureTranslations = Record<
  Language,
  TranslationDictionary
>

const i18n = i18next.createInstance()

function isLanguage(value: string): value is Language {
  return supportedLanguages.some((language) => language === value)
}

function applyDirection(language: Language): void {
  document.documentElement.lang = language
  document.documentElement.dir = language === 'en' ? 'ltr' : 'rtl'
}

export async function initializeI18n(): Promise<void> {
  const language = await window.api.language.get()

  await i18n.use(initReactI18next).init({
    lng: language,
    fallbackLng: 'en',
    supportedLngs: [...supportedLanguages],
    defaultNS: 'translation',
    ns: ['translation'],
    resources: {
      fa: { translation: {} },
      ps: { translation: {} },
      en: { translation: {} }
    },
    interpolation: {
      escapeValue: false
    },
    react: {
      useSuspense: false,
      bindI18nStore: 'added removed'
    }
  })

  applyDirection(language)

  i18n.on('languageChanged', (value: string) => {
    if (isLanguage(value)) {
      applyDirection(value)
    }
  })

  window.api.language.subscribe((value) => {
    if (i18n.language !== value) {
      void i18n.changeLanguage(value).catch((error: unknown) => {
        console.error('[MetaBase] Language synchronization failed:', error)
      })
    }
  })
}

export async function setLanguage(language: Language): Promise<void> {
  const savedLanguage = await window.api.language.set(language)
  await i18n.changeLanguage(savedLanguage)
}

export function registerFeatureTranslations(
  feature: string,
  translations: FeatureTranslations
): void {
  if (!i18n.isInitialized) {
    throw new Error('i18n has not been initialized')
  }

  for (const language of supportedLanguages) {
    i18n.addResourceBundle(
      language,
      feature,
      translations[language],
      true,
      true
    )
  }
}

export default i18n