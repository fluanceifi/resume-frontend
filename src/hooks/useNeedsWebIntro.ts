import { useSyncExternalStore } from 'react'

// 모바일과 태블릿 브라우저는 PDF를 페이지 안에 제대로 띄우지 못한다.
// (안드로이드는 표시하지 못하고, iOS Safari는 첫 장만 이미지로 보여준다)
// 터치 기기와 아주 좁은 창, PDF 뷰어가 없는 브라우저를 여기에 해당하는 것으로 본다.
const cannotFitPdf = window.matchMedia('(pointer: coarse), (max-width: 480px)')

function subscribe(onChange: () => void) {
  cannotFitPdf.addEventListener('change', onChange)
  return () => cannotFitPdf.removeEventListener('change', onChange)
}

const getSnapshot = () => cannotFitPdf.matches || navigator.pdfViewerEnabled === false

/** PDF 대신 웹 소개를 보여줘야 하는 환경인지 알려준다. */
export function useNeedsWebIntro() {
  return useSyncExternalStore(subscribe, getSnapshot)
}
