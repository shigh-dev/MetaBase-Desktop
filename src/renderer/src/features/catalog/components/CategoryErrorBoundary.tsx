// src/renderer/src/features/catalog/components/CategoryErrorBoundary.tsx

import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleAlert, RefreshCw } from 'lucide-react'

function CategoryFallback({ retry }: { retry: () => void }): React.JSX.Element {
  const { t } = useTranslation('catalog')
  return <section role="alert" className="mb-panel flex flex-col items-center gap-3 rounded-app-lg border border-line bg-surface px-4 py-8 text-center">
    <CircleAlert size={28} className="text-danger" aria-hidden="true" />
    <h2 className="text-base font-semibold text-content">{t('categoryRenderError')}</h2>
    <p className="text-sm text-content-secondary">{t('categoryRenderRetry')}</p>
    <button type="button" onClick={retry} className="inline-flex min-h-10 items-center gap-2 rounded-app-md border border-line px-4 text-sm text-content hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-brand"><RefreshCw size={16} aria-hidden="true" />{t('retry')}</button>
  </section>
}

export default class CategoryErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) console.error('[MetaBase] Category render failed', error, info.componentStack)
  }

  render(): ReactNode {
    return this.state.failed ? <CategoryFallback retry={() => this.setState({ failed: false })} /> : this.props.children
  }
}
