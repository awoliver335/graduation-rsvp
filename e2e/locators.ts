import type { Page } from '@playwright/test'

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const codeInput = (page: Page) => page.getByLabel('Enter invitation code')
export const ticket = (page: Page, name: string) => page.getByRole('article', { name, exact: true })
export const saved = (page: Page) => page.getByRole('heading', { name: 'RSVP saved' })
