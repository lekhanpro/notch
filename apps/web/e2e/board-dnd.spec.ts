import { test, expect } from '@playwright/test';

const BOARD_URL = '/boards/test-board-id';

test.describe('Board Page - Drag and Drop', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to the board page
    await page.goto(BOARD_URL);

    // Wait for the board to fully load
    await page.waitForSelector('[data-testid="board-container"]', {
      state: 'visible',
      timeout: 10000,
    });
  });

  test('should render the board with all columns', async ({ page }) => {
    // Verify the board title is visible
    const boardTitle = page.locator('[data-testid="board-title"]');
    await expect(boardTitle).toBeVisible();

    // Verify all four default columns are rendered
    const columns = page.locator('[data-testid="column"]');
    await expect(columns).toHaveCount(4);

    // Verify column names
    const columnNames = ['To Do', 'In Progress', 'Review', 'Done'];
    for (let i = 0; i < columnNames.length; i++) {
      const columnHeader = columns.nth(i).locator('[data-testid="column-header"]');
      await expect(columnHeader).toContainText(columnNames[i]);
    }
  });

  test('should render task cards within columns', async ({ page }) => {
    // Verify that task cards are present
    const taskCards = page.locator('[data-testid="task-card"]');
    const cardCount = await taskCards.count();
    expect(cardCount).toBeGreaterThan(0);

    // Verify the first task card has required elements
    const firstCard = taskCards.first();
    await expect(firstCard).toBeVisible();

    // Card should have a title
    const cardTitle = firstCard.locator('[data-testid="task-card-title"]');
    await expect(cardTitle).toBeVisible();
    const titleText = await cardTitle.textContent();
    expect(titleText?.length).toBeGreaterThan(0);
  });

  test('should display column task counts', async ({ page }) => {
    const columns = page.locator('[data-testid="column"]');
    const firstColumn = columns.first();

    // Each column should show a task count badge
    const countBadge = firstColumn.locator('[data-testid="column-count"]');
    await expect(countBadge).toBeVisible();

    const countText = await countBadge.textContent();
    expect(parseInt(countText || '0', 10)).toBeGreaterThanOrEqual(0);
  });

  test('should drag a card from "To Do" to "In Progress"', async ({ page }) => {
    // Find the first card in the "To Do" column
    const todoColumn = page.locator('[data-testid="column"]').filter({ hasText: 'To Do' });
    const firstCard = todoColumn.locator('[data-testid="task-card"]').first();

    // Store the card title for verification after drag
    const cardTitle = await firstCard.locator('[data-testid="task-card-title"]').textContent();
    expect(cardTitle).toBeTruthy();

    // Get the target column ("In Progress")
    const inProgressColumn = page.locator('[data-testid="column"]').filter({ hasText: 'In Progress' });
    const dropZone = inProgressColumn.locator('[data-testid="column-drop-zone"]');

    // Get bounding boxes for drag source and target
    const sourceBox = await firstCard.boundingBox();
    const targetBox = await dropZone.boundingBox();

    expect(sourceBox).toBeTruthy();
    expect(targetBox).toBeTruthy();

    if (sourceBox && targetBox) {
      // Perform drag and drop using mouse events
      const sourceX = sourceBox.x + sourceBox.width / 2;
      const sourceY = sourceBox.y + sourceBox.height / 2;
      const targetX = targetBox.x + targetBox.width / 2;
      const targetY = targetBox.y + targetBox.height / 2;

      // Start drag
      await page.mouse.move(sourceX, sourceY);
      await page.mouse.down();
      await page.waitForTimeout(150); // Wait for drag initialization

      // Move to target (with intermediate steps for smoother drag)
      const steps = 10;
      for (let i = 1; i <= steps; i++) {
        const progress = i / steps;
        const currentX = sourceX + (targetX - sourceX) * progress;
        const currentY = sourceY + (targetY - sourceY) * progress;
        await page.mouse.move(currentX, currentY);
        await page.waitForTimeout(50);
      }

      // Drop
      await page.mouse.up();
    }

    // Wait for the UI to update after the drop
    await page.waitForTimeout(500);

    // Verify the card is now in the "In Progress" column
    const movedCard = inProgressColumn.locator('[data-testid="task-card"]').filter({
      hasText: cardTitle!,
    });
    await expect(movedCard).toBeVisible({ timeout: 5000 });

    // Verify the card is no longer in the "To Do" column
    const remainingInTodo = todoColumn.locator('[data-testid="task-card"]').filter({
      hasText: cardTitle!,
    });
    await expect(remainingInTodo).toHaveCount(0);
  });

  test('should show a drag preview when dragging a card', async ({ page }) => {
    const todoColumn = page.locator('[data-testid="column"]').filter({ hasText: 'To Do' });
    const firstCard = todoColumn.locator('[data-testid="task-card"]').first();

    const sourceBox = await firstCard.boundingBox();
    expect(sourceBox).toBeTruthy();

    if (sourceBox) {
      const sourceX = sourceBox.x + sourceBox.width / 2;
      const sourceY = sourceBox.y + sourceBox.height / 2;

      // Start drag
      await page.mouse.move(sourceX, sourceY);
      await page.mouse.down();
      await page.waitForTimeout(200);

      // Move slightly to trigger drag preview
      await page.mouse.move(sourceX + 50, sourceY + 20);

      // Verify drag overlay or preview is visible
      const dragOverlay = page.locator('[data-testid="drag-overlay"]');
      await expect(dragOverlay).toBeVisible({ timeout: 3000 });

      // Cancel drag
      await page.keyboard.press('Escape');
      await page.mouse.up();
    }
  });

  test('should highlight the drop target column when dragging over it', async ({ page }) => {
    const todoColumn = page.locator('[data-testid="column"]').filter({ hasText: 'To Do' });
    const firstCard = todoColumn.locator('[data-testid="task-card"]').first();
    const inProgressColumn = page.locator('[data-testid="column"]').filter({ hasText: 'In Progress' });

    const sourceBox = await firstCard.boundingBox();
    const targetBox = await inProgressColumn.boundingBox();

    expect(sourceBox).toBeTruthy();
    expect(targetBox).toBeTruthy();

    if (sourceBox && targetBox) {
      const sourceX = sourceBox.x + sourceBox.width / 2;
      const sourceY = sourceBox.y + sourceBox.height / 2;
      const targetX = targetBox.x + targetBox.width / 2;
      const targetY = targetBox.y + targetBox.height / 2;

      // Start drag
      await page.mouse.move(sourceX, sourceY);
      await page.mouse.down();
      await page.waitForTimeout(200);

      // Move to target column
      await page.mouse.move(targetX, targetY);
      await page.waitForTimeout(200);

      // Verify the target column has a visual highlight
      const isHighlighted = await inProgressColumn.evaluate((el) => {
        return el.classList.contains('drop-target-active') ||
               el.getAttribute('data-drop-active') === 'true' ||
               window.getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
      });
      expect(isHighlighted).toBeTruthy();

      // Cancel drag
      await page.keyboard.press('Escape');
      await page.mouse.up();
    }
  });

  test('should persist card position after page reload', async ({ page }) => {
    // Get the initial state of "In Progress" column
    const inProgressColumn = page.locator('[data-testid="column"]').filter({ hasText: 'In Progress' });
    const initialCardCount = await inProgressColumn.locator('[data-testid="task-card"]').count();

    // Perform a drag from "To Do" to "In Progress"
    const todoColumn = page.locator('[data-testid="column"]').filter({ hasText: 'To Do' });
    const firstCard = todoColumn.locator('[data-testid="task-card"]').first();
    const cardTitle = await firstCard.locator('[data-testid="task-card-title"]').textContent();

    const sourceBox = await firstCard.boundingBox();
    const targetBox = await inProgressColumn.locator('[data-testid="column-drop-zone"]').boundingBox();

    if (sourceBox && targetBox) {
      await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(150);
      await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2);
      await page.mouse.up();
    }

    // Wait for API call to persist
    await page.waitForTimeout(1000);

    // Reload the page
    await page.reload();
    await page.waitForSelector('[data-testid="board-container"]', { state: 'visible' });

    // Verify the card is still in "In Progress" after reload
    const reloadedInProgress = page.locator('[data-testid="column"]').filter({ hasText: 'In Progress' });
    const newCardCount = await reloadedInProgress.locator('[data-testid="task-card"]').count();
    expect(newCardCount).toBe(initialCardCount + 1);

    // Verify the specific card is present
    const movedCard = reloadedInProgress.locator('[data-testid="task-card"]').filter({
      hasText: cardTitle!,
    });
    await expect(movedCard).toBeVisible();
  });

  test('should update column task counts after drag and drop', async ({ page }) => {
    const todoColumn = page.locator('[data-testid="column"]').filter({ hasText: 'To Do' });
    const inProgressColumn = page.locator('[data-testid="column"]').filter({ hasText: 'In Progress' });

    // Get initial counts
    const initialTodoCount = parseInt(
      (await todoColumn.locator('[data-testid="column-count"]').textContent()) || '0',
      10,
    );
    const initialInProgressCount = parseInt(
      (await inProgressColumn.locator('[data-testid="column-count"]').textContent()) || '0',
      10,
    );

    // Perform drag
    const firstCard = todoColumn.locator('[data-testid="task-card"]').first();
    const sourceBox = await firstCard.boundingBox();
    const targetBox = await inProgressColumn.locator('[data-testid="column-drop-zone"]').boundingBox();

    if (sourceBox && targetBox) {
      await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(150);
      await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2);
      await page.mouse.up();
    }

    await page.waitForTimeout(500);

    // Verify counts updated
    const newTodoCount = parseInt(
      (await todoColumn.locator('[data-testid="column-count"]').textContent()) || '0',
      10,
    );
    const newInProgressCount = parseInt(
      (await inProgressColumn.locator('[data-testid="column-count"]').textContent()) || '0',
      10,
    );

    expect(newTodoCount).toBe(initialTodoCount - 1);
    expect(newInProgressCount).toBe(initialInProgressCount + 1);
  });
});
