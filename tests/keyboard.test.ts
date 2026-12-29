import { isQuickSaveKey, paginationArrowDelta } from "../lib/keyboard.ts";

function check(desc: string, condition: boolean) {
  if (!condition) {
    console.error(`  fail ${desc}`);
    process.exit(1);
  }
  console.log(`  ok   ${desc}`);
}

console.log("\n── keyboard shortcuts ──\n");

// 1. Command + Enter (Mac)
check("metaKey + Enter is recognized as quick save", isQuickSaveKey({ metaKey: true, ctrlKey: false, key: "Enter" } as any));

// 2. Ctrl + Enter (Windows / Linux)
check("ctrlKey + Enter is recognized as quick save", isQuickSaveKey({ metaKey: false, ctrlKey: true, key: "Enter" } as any));

// 3. Both metaKey and ctrlKey + Enter
check("metaKey + ctrlKey + Enter is recognized as quick save", isQuickSaveKey({ metaKey: true, ctrlKey: true, key: "Enter" } as any));

// 4. Plain Enter without modifier is NOT quick save
check("plain Enter without modifier is not quick save", !isQuickSaveKey({ metaKey: false, ctrlKey: false, key: "Enter" } as any));

// 5. Shift + Enter is NOT quick save
check("shiftKey + Enter is not quick save", !isQuickSaveKey({ metaKey: false, ctrlKey: false, shiftKey: true, key: "Enter" } as any));

// 6. Alt + Enter is NOT quick save
check("altKey + Enter is not quick save", !isQuickSaveKey({ metaKey: false, ctrlKey: false, altKey: true, key: "Enter" } as any));

// 7. Command + another key (e.g. 's') is NOT quick save
check("metaKey + 's' is not quick save key", !isQuickSaveKey({ metaKey: true, ctrlKey: false, key: "s" } as any));

// 8. Ctrl + another key is NOT quick save
check("ctrlKey + 'k' is not quick save key", !isQuickSaveKey({ metaKey: false, ctrlKey: true, key: "k" } as any));

// 9. ArrowLeft / ArrowRight pagination delta
const plain = { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };
const openCtx = { isFormField: false, dialogOpen: false };
check("plain ArrowLeft returns -1", paginationArrowDelta({ ...plain, key: "ArrowLeft" }, openCtx) === -1);
check("plain ArrowRight returns 1", paginationArrowDelta({ ...plain, key: "ArrowRight" }, openCtx) === 1);
check("metaKey + ArrowRight returns 0", paginationArrowDelta({ ...plain, metaKey: true, key: "ArrowRight" }, openCtx) === 0);
check("ctrlKey + ArrowLeft returns 0", paginationArrowDelta({ ...plain, ctrlKey: true, key: "ArrowLeft" }, openCtx) === 0);
check("altKey + ArrowLeft returns 0", paginationArrowDelta({ ...plain, altKey: true, key: "ArrowLeft" }, openCtx) === 0);
check("shiftKey + ArrowRight returns 0", paginationArrowDelta({ ...plain, shiftKey: true, key: "ArrowRight" }, openCtx) === 0);
check("defaultPrevented ArrowRight returns 0", paginationArrowDelta({ ...plain, defaultPrevented: true, key: "ArrowRight" }, openCtx) === 0);
check("ArrowRight in form field returns 0", paginationArrowDelta({ ...plain, key: "ArrowRight" }, { isFormField: true, dialogOpen: false }) === 0);
check("ArrowLeft in open dialog returns 0", paginationArrowDelta({ ...plain, key: "ArrowLeft" }, { isFormField: false, dialogOpen: true }) === 0);
check("ArrowUp returns 0", paginationArrowDelta({ ...plain, key: "ArrowUp" }, openCtx) === 0);

console.log("\n18 passed, 0 failed\n");
