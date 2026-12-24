// The Books area of the app. Each page lives in its own file under ./books;
// this module is the single entry point the router imports (lazily).
import './books.css'

export { BooksPage } from './books/BooksPage'
export { BookDetailPage } from './books/BookDetailPage'
export { CurrentReadPage } from './books/CurrentReadPage'
export { BookEditorPage } from './books/BookEditorPage'
export { ReadingEntryEditorPage } from './books/ReadingEntryEditorPage'
export { RecommendationsPage } from './books/RecommendationsPage'
export { RecommendationEditorPage } from './books/RecommendationEditorPage'
