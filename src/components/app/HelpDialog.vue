<script setup lang="ts">
import AppDialog from "@/components/common/AppDialog.vue";

const emit = defineEmits<{
  (event: "close"): void;
}>();
</script>

<template>
  <AppDialog
    title="WebSee 도움말"
    panel-class="help-dialog"
    close-label="도움말 닫기"
    @close="emit('close')"
  >
    <div class="help-dialog__body">
      <p>
        툴바의 <strong>파일</strong>에서 일반 파일과 압축파일을 함께 선택할 수
        있습니다. 압축파일 하나를 선택하면 바로 내부 목록이 열립니다.
        <strong>압축 풀기</strong>를 누르고 저장 폴더를 선택하면, 체크한
        압축파일이나 현재 열어 둔 압축파일 전체를 각각의 하위 폴더에 저장합니다.
        왼쪽 탐색 트리에서 폴더와 압축파일을 열 수 있습니다. 이미지와 텍스트
        파일은 왼쪽에서 미리 보고 상세보기로 열 수 있습니다. PDF는
        더블클릭하거나 <kbd>Enter</kbd>를 누르면 새 탭에서 열립니다. 압축파일의
        이미지 썸네일과 해상도는 순서대로 불러옵니다. 7z 파일에서는 현재 화면에
        보이는 이미지의 썸네일과 해상도를 불러옵니다.
      </p>
      <p>
        음악과 동영상은 왼쪽 미리보기에서 재생할 수 있습니다. 파일을
        더블클릭하거나 미리보기의 <strong>플레이어 크게 열기</strong> 버튼을
        누르면 큰 플레이어로 열립니다. 재생 위치와 음량은 플레이어에서 조절하고
        <kbd>Esc</kbd>로 닫습니다. 재생 가능한 코덱은 브라우저와 운영체제에 따라
        다릅니다.
      </p>
      <p>
        <strong>파일 필터</strong>에서 이름이나 확장자를 입력하거나 파일 형식을 여러 개
        골라 목록과 썸네일을 좁힐 수 있습니다. 문서에는 텍스트·자막·PDF가 포함됩니다.
        전체 선택과 <kbd>Shift</kbd> 범위 선택은
        표시된 항목에 적용되며, 필터로 숨겨진 항목의 체크는 유지됩니다.
      </p>
      <p>
        여러 항목을 체크하고 <strong>파일 정보</strong>를 열면 개수와 용량
        합계를 볼 수 있습니다. 음악·동영상은 <strong>연속 재생</strong>으로 현재
        목록 순서대로 재생합니다. 텍스트·자막 파일을 체크한 뒤 <strong>내용 찾기</strong>를
        누르면 본문을 검색하고 일치하는 줄을 열 수 있습니다. SVG는
        <strong>변환</strong>에서 원하는 크기의 PNG로 저장할 수 있습니다.
      </p>
      <p>
        CSV와 TSV는 첫 행을 제목으로 고정한 표로 열립니다. 큰 표는 하단의
        <strong>이전</strong>과 <strong>다음</strong> 버튼으로 페이지를 이동합니다.
        Markdown 파일은 미리보기로 열립니다. <strong>편집</strong> 왼쪽의
        <strong>표 보기</strong> 또는 <strong>Markdown 미리보기</strong> 버튼을 누르면
        원문과 미리보기를 전환할 수 있습니다.
        <strong>내용 찾기</strong> 결과를 열면 원문에서 일치하는 부분을 강조합니다.
        <strong>편집</strong>을 누르면 항상 원문을 수정합니다. 원본 쓰기 권한이
        있으면 바로 저장하고, 권한이 없거나 압축파일 내부의 텍스트이면
        <strong>다른 이름으로 저장</strong>을 사용합니다. 편집 중에는
        <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> + <kbd>S</kbd>로 저장할 수 있습니다.
      </p>
      <dl>
        <div>
          <dt><kbd>F1</kbd></dt>
          <dd>도움말 열기</dd>
        </div>
        <div>
          <dt><kbd>F5</kbd></dt>
          <dd>
            이미지 상세보기에서는 현재 이미지, 목록에서는 현재 폴더 새로고침
          </dd>
        </div>
        <div>
          <dt><kbd>Enter</kbd></dt>
          <dd>
            선택한 항목 열기 · 이미지와 텍스트 상세보기 닫기 (텍스트 편집 중에는
            줄바꿈)
          </dd>
        </div>
        <div>
          <dt><kbd>I</kbd></dt>
          <dd>목록·썸네일에서 선택한 파일의 상세 정보 열기</dd>
        </div>
        <div>
          <dt><kbd>Esc</kbd></dt>
          <dd>상세보기에서 브라우저로 돌아가기</dd>
        </div>
        <div>
          <dt><kbd>Backspace</kbd></dt>
          <dd>폴더·압축파일 목록에서 상위 위치로 돌아가기</dd>
        </div>
        <div>
          <dt><kbd>←</kbd> <kbd>↑</kbd> / <kbd>→</kbd> <kbd>↓</kbd></dt>
          <dd>이전·다음 이미지 또는 반쪽 페이지</dd>
        </div>
        <div>
          <dt><kbd>+</kbd> <kbd>−</kbd></dt>
          <dd>확대·축소</dd>
        </div>
        <div>
          <dt><kbd>휠</kbd></dt>
          <dd>확대 이미지 상하 이동</dd>
        </div>
        <div>
          <dt><kbd>Shift</kbd> + <kbd>휠</kbd></dt>
          <dd>확대 이미지 좌우 이동</dd>
        </div>
        <div>
          <dt>트랙패드 핀치</dt>
          <dd>확대·축소</dd>
        </div>
        <div>
          <dt><kbd>0</kbd></dt>
          <dd>화면 맞춤</dd>
        </div>
        <div>
          <dt><kbd>1</kbd></dt>
          <dd>실제 크기 100%</dd>
        </div>
        <div>
          <dt><kbd>2</kbd></dt>
          <dd>폭 맞춤</dd>
        </div>
        <div>
          <dt><kbd>E</kbd></dt>
          <dd>화질 개선 켜기·끄기</dd>
        </div>
        <div>
          <dt><kbd>T</kbd></dt>
          <dd>번역 레이어 표시·숨김</dd>
        </div>
        <div>
          <dt><kbd>R</kbd></dt>
          <dd>시계 방향 회전</dd>
        </div>
        <div>
          <dt><kbd>F</kbd></dt>
          <dd>전체화면</dd>
        </div>
        <div>
          <dt><kbd>Space</kbd></dt>
          <dd>
            목록·썸네일에서는 <strong>체크 선택</strong>이 켜져 있으면 현재
            항목을 체크하거나 해제합니다. 이미지 뷰어에서는 다음 이미지 또는
            반쪽 페이지로 이동합니다.
          </dd>
        </div>
        <div>
          <dt><kbd>Shift</kbd> + 클릭</dt>
          <dd>목록·썸네일에서 체크 선택을 켜고 시작 항목을 클릭한 뒤, 끝 항목을 Shift+클릭하면 해당 범위를 체크합니다.</dd>
        </div>
      </dl>
      <p>
        이미지 뷰어에서 배율 숫자를 누르면 화면 맞춤, 폭 맞춤, 실제 크기를 선택할 수 있습니다.
        <strong>보기</strong> 메뉴에서 이미지를 회전하거나 반쪽 보기를 켤 수 있습니다.
        반쪽 보기를 켜면 읽기 방향도 바꿀 수 있습니다.
        투명한 부분은 기본으로 체크무늬로 표시됩니다. 같은 메뉴에서 배경을 밝게 또는
        어둡게 바꾸면 다음에 뷰어를 열 때도 선택한 배경이 적용됩니다.
      </p>
      <p>
        <strong>보기 → 화질 개선</strong>은 이미지의 선과 글자를 조금 더 또렷하게
        표시합니다. 일반 이미지는 GPU로 처리하며,
        크기가 너무 크거나 WebGL을 사용할 수 없으면 가벼운 대비 보정으로 자동
        전환됩니다. 움직이는 GIF와 SVG에는 적용하지 않습니다.
      </p>
      <p>
        메인 툴바의 <strong>옵션</strong>에서 <strong>OCR 기능 사용</strong>을
        켜면 이미지 상세보기의 <strong>OCR</strong> 메뉴와 메인 툴바의
        <strong>일괄 번역</strong> 버튼이 표시됩니다. 이미지를 번역하면 말풍선과
        텍스트가 한국어로 표시되며, 번역 레이어의 마지막 표시·숨김 상태는 다음
        이미지와 다음 실행에도 유지됩니다. 기본 OCR 엔진은 최초 사용 시 영역 감지 모델 약 11MB와
        Baberu OCR 모델 약 121MB를 내려받으며, 저장된 모델도 옵션에서 관리할 수
        있습니다. 이미지 뷰어의 <strong>OCR</strong> 메뉴에서 처음에는
        <strong>번역</strong>을, 결과가 있으면 <strong>다시 번역</strong>을
        선택합니다. 현재 이미지의 번역 파일이 저장되어 있으면
        <strong>번역 삭제</strong>도 표시됩니다.
      </p>
      <p>
        이미지의 일부만 번역하려면 <strong>OCR → 영역 지정 번역</strong>을
        선택하고 원하는 부분을 사각형으로 드래그하세요. 선택한 영역에 번역문이
        표시되고 다른 영역의 번역은 유지됩니다. <kbd>Esc</kbd>로 영역 선택을
        취소할 수 있습니다. 원문을 복사하려면
        <strong>텍스트 추출</strong>을 선택하고 원하는 부분을 드래그하세요.
        원본 이미지 전체에서 글자를 추출하려면 <strong>전체 선택</strong>을 누르세요.
        오른쪽 아래 결과에서 필요한 문장을 선택하거나
        <strong>전체 복사</strong>를 누를 수 있습니다.
      </p>
      <p>
        <strong>폴더 열기</strong>로 연 파일은 쓰기 권한을 허용하면 번역 결과를
        원본 폴더의 숨김용 <code>.websee</code> 폴더에 저장합니다. 일반 이미지는
        파일별 JSON으로, 압축파일은 압축파일별 JSON 하나로 보존하며 다음에 열 때
        자동으로 불러옵니다. 현재 폴더의 저장 용량 확인·사용하지 않는 데이터
        정리·전체 삭제는 <strong>일괄 번역</strong> 창에서 할 수 있습니다.
        일부만 지우려면 목록에서 체크한 뒤 <strong>현재 폴더 번역 데이터 → 선택 항목 번역 삭제</strong>를
        누르세요. 압축파일을 체크하면 내부 번역 전체를, 압축파일 안에서 이미지를
        체크하면 해당 이미지의 번역만 삭제합니다.
        이미지 파일만 드래그한 경우에는 <strong>OCR → 번역</strong>을 처음
        선택할 때 원본 폴더를 지정하면 저장된 결과를 먼저 불러옵니다.
      </p>
      <p>
        <strong>일괄 번역</strong>은 목록에서 체크한 이미지와 압축파일을
        처리합니다. 압축파일을 체크하면 내부 이미지 전체를, 압축파일을 열고
        이미지를 체크하면 해당 이미지만 번역합니다. 체크한 항목이 없으면 현재
        폴더의 이미지를 번역하며 압축파일 포함 여부를 고를 수 있습니다. 저장된
        결과는 기본적으로 건너뛰므로 중지하거나 WebSee를 다시 연 뒤에도 같은
        작업을 이어갈 수 있습니다. 하위 폴더는 포함하지 않습니다.
      </p>
      <p class="help-dialog__privacy">
        선택한 파일은 서버에 업로드되지 않고 이 브라우저에서만 처리됩니다.
      </p>
    </div>
  </AppDialog>
</template>

<style lang="scss">
.help-dialog {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: min(640px, 100%);
  max-height: min(90vh, 780px);

  &__body {
    padding: 13px 16px 8px;
    overflow-y: auto;
  }

  p {
    margin: 0 0 12px;
  }

  dl {
    margin: 0 0 12px;
    background: #fff;
    border: 1px solid var(--color-shadow);

    div {
      display: grid;
      grid-template-columns: 150px 1fr;
      min-height: 28px;
      border-bottom: 1px solid #e4e4e4;

      &:last-child {
        border-bottom: 0;
      }
    }

    dt,
    dd {
      padding: 5px 8px;
      margin: 0;
    }
  }

  kbd {
    padding: 1px 5px;
    font: inherit;
    background: #f6f6f6;
    border: 1px solid #aaa;
    border-radius: 2px;
    box-shadow: 0 1px #777;
  }

  &__privacy {
    color: var(--color-muted);
  }
}
</style>
