import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile-375px', width: 375, height: 812 },
  { name: 'desktop-1280px', width: 1280, height: 800 },
] as const;

for (const viewport of VIEWPORTS) {
  test.describe(`Responsive & A11y Audit (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('renders without horizontal overflow, passes axe WCAG checks, completes payment flow & persists history', async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.goto('/');

      // 1. Check zero horizontal overflow at initial state
      const initialOverflow = await page.evaluate(() => {
        return (
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth
        );
      });
      expect(initialOverflow).toBe(false);

      // 2. Run axe accessibility check on initial form
      const initialAxe = await new AxeBuilder({ page }).analyze();
      expect(initialAxe.violations).toEqual([]);

      // 3. Fill checkout form and verify live preview
      await page.getByLabel('Amount').fill('1499.50');
      await page.getByLabel('Cardholder Name').fill('Abhishek Kumar');
      await page.getByLabel('Card Number').fill('4242424242424242');
      await page.getByLabel('Expiry (MM/YY)').fill('0829');
      await page.getByLabel(/CVV/i).fill('123');

      const preview = page.getByTestId('card-preview');
      await expect(preview).toContainText('Abhishek Kumar');
      await expect(preview).toContainText('08/29');
      await expect(preview).toContainText('4242');
      await expect(preview).toContainText('VISA');

      // 4. Submit payment and wait for Processing -> Terminal outcome
      const payButton = page.getByRole('button', { name: /pay/i });
      await expect(payButton).toBeEnabled();
      await payButton.click();

      const processingHeading = page.getByRole('heading', {
        name: /processing payment/i,
      });
      await expect(processingHeading).toBeFocused();
      await expect(processingHeading).toBeInViewport();

      const outcomeHeading = page.getByRole('heading', {
        name: /payment (successful|failed|timed out)/i,
      });
      await expect(outcomeHeading).toBeVisible({ timeout: 10_000 });

      // Verify focus moved to the outcome heading
      await expect(outcomeHeading).toBeFocused();

      // 5. Check zero horizontal overflow & zero axe violations in outcome state
      const outcomeOverflow = await page.evaluate(() => {
        return (
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth
        );
      });
      expect(outcomeOverflow).toBe(false);

      const outcomeAxe = await new AxeBuilder({ page }).analyze();
      expect(outcomeAxe.violations).toEqual([]);

      // 6. Verify Transaction History persisted across page reload and modal opens cleanly
      await page.reload();
      const historyBtn = page
        .getByRole('button', { name: /view transaction/i })
        .first();
      await expect(historyBtn).toBeVisible();
      await historyBtn.click();

      const modal = page.getByRole('dialog');
      await expect(modal).toBeVisible();
      const modalAxe = await new AxeBuilder({ page }).analyze();
      expect(modalAxe.violations).toEqual([]);

      await page.getByRole('button', { name: /close transaction details/i }).click();
      await expect(modal).not.toBeVisible();

      expect(pageErrors).toEqual([]);
    });
  });
}
