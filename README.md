# React + TypeScript + Vite

## Supabase 데이터베이스 설정

초기 테이블, RLS 정책, 비공개 이미지 버킷은
[`supabase/migrations/20261211000100_initial_schema.sql`](./supabase/migrations/20261211000100_initial_schema.sql)
에 정의되어 있습니다.

1. Supabase 프로젝트를 생성합니다.
2. 대시보드의 **SQL Editor**에서 위 마이그레이션 파일 전체를 실행합니다.
3. `categories`와 `resources` 테이블에 사용자별 RLS가 활성화되었는지 확인합니다.
4. `resource-images` 버킷이 비공개로 생성되었는지 확인합니다.

자료는 `category_id`를 통해 카테고리와 연결됩니다. 카테고리와 자료 모두
`user_id`로 소유자를 지정하며, 자료의 카테고리도 같은 사용자의 것이어야 합니다.
기존 localStorage 자료 반복 이전 방지를 위해 자료의 원본 ID를 보관하는
`legacy_id` 열에 사용자별 고유 인덱스가 설정되어 있습니다.

클라이언트 앱에는 Supabase Project URL과 공개용 anon/publishable key만 사용합니다.
`service_role` 키는 브라우저 코드나 클라이언트 환경변수에 넣지 마세요.

## Supabase 환경변수 및 인증

1. Supabase 대시보드에서 **Project Settings → API**로 이동해 Project URL과
   anon/public key(또는 publishable key)를 확인합니다.
2. 프로젝트 루트에서 `.env.example`을 `.env.local`로 복사한 뒤 아래 값을 채웁니다.

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLIC_KEY
   ```

3. Vite 개발 서버를 재시작합니다. Netlify 배포 시에는 같은 두 변수를 사이트의
   환경변수 설정에 추가하고 새 배포를 실행합니다.
4. Supabase의 **Authentication → URL Configuration**에서 로컬 주소
   `http://localhost:5173`과 배포 주소 `https://moamoa-app.netlify.app`을
   Site URL/Redirect URLs에 설정합니다.
5. 앱은 Vite 개발 모드에서 `http://localhost:5173`을 이메일 인증 리디렉션 주소로
   사용하며, Netlify 프로덕션 빌드에서는 `https://moamoa-app.netlify.app`을
   사용합니다.
6. **Authentication → Providers → Email**에서 이메일 인증 설정을 확인합니다.
   인증이 켜져 있으면 회원가입 후 이메일 확인을 마쳐야 로그인할 수 있습니다.

`.env.local`은 Git에 추가하지 마세요. 브라우저에 넣을 수 있는 키는 공개용
anon/publishable key뿐입니다. `service_role` 키는 어떤 `VITE_` 변수에도 넣지 마세요.
환경변수가 없거나 URL 형식이 잘못되면 앱은 로그인 기능을 활성화하지 않고 설정 안내를
표시합니다.

## 사용자별 자료 저장 및 기존 자료 이전

자료 및 카테고리는 로그인한 사용자의 `user_id`로 조회·저장하며, 자료는
`category_id`로 카테고리에 연결됩니다. 이미지 버킷은 비공개로 유지하고
사용자 ID 폴더의 signed URL을 통해 표시합니다.

이전한 이미지 형식이 원래 앱에서 허용하던 모든 `image/*` 형식과 맞도록,
초기 스키마 실행 후 **SQL Editor에서**
[`supabase/migrations/20261211000200_allow_image_mime_types.sql`](./supabase/migrations/20261211000200_allow_image_mime_types.sql)
도 실행하세요. 이 파일은 기존 버킷을 비공개로 유지하고 2MB 제한을 유지하면서
이미지 MIME 허용 범위를 설정합니다.

## 휴지통 및 자료 복구

자료를 삭제하면 즉시 데이터베이스에서 제거하지 않고 `deleted_at`을 설정해
휴지통으로 옮깁니다. 휴지통 자료는 7일 안에 복구할 수 있으며, 직접 영구 삭제하면
자료 행과 Storage 이미지를 함께 정리합니다. 보관 기간이 지난 자료는 휴지통에서
숨겨지고 다음 자료 동기화 시 영구 삭제됩니다.

기존 Supabase 프로젝트에 휴지통 기능을 적용하려면 **SQL Editor에서**
[`supabase/migrations/20261211000300_add_resource_trash.sql`](./supabase/migrations/20261211000300_add_resource_trash.sql)
을 실행한 뒤 앱을 다시 불러오세요. 기존 자료는 `deleted_at = null` 상태로
유지되며, 기존 사용자별 RLS 정책은 변경하지 않습니다.

## 문서 파일 업로드

PDF, PPT/PPTX, DOC/DOCX, HWP/HWPX 문서는 별도 비공개 버킷
`resource-documents`에 저장됩니다. 각 자료 행에는 원본 파일명, 확장자, 파일
크기, Storage 경로가 저장되며, 로그인한 사용자의 `user_id` 폴더와 RLS 정책으로
본인 파일만 조회·다운로드할 수 있습니다.

기존 Supabase 프로젝트에 문서 업로드를 적용하려면 **SQL Editor에서**
[`supabase/migrations/20261215000100_add_resource_documents.sql`](./supabase/migrations/20261215000100_add_resource_documents.sql)
을 한 번 실행하세요. 이 파일은 기존 `resources` 행과 이미지 버킷을 변경하지
않고, 문서 컬럼과 비공개 문서 버킷/사용자별 Storage 정책만 추가합니다.

문서 파일은 최대 20MB까지 업로드할 수 있습니다. 업로드가 완료된 뒤 자료 행
저장에 실패하면 업로드한 임시 문서는 삭제하며, 자료를 영구 삭제하면 문서
Storage 객체도 함께 삭제합니다.

## Netlify 재배포

Supabase SQL 실행 후 앱 코드를 Netlify에 배포합니다.

1. Netlify의 **Deploys → Deploy site** 또는 Git 연동 저장소의 새 커밋 배포를
   실행합니다.
2. **Site configuration → Environment variables**에 기존
   `VITE_SUPABASE_URL`과 `VITE_SUPABASE_ANON_KEY`가 그대로 있는지 확인합니다.
3. 배포가 끝난 뒤 로그인하고 자료 추가 화면에서 문서 선택, 파일명 표시,
   카테고리 저장, 다운로드를 확인합니다.

`service_role` 키는 Netlify 환경변수와 브라우저 코드에 넣지 마세요.

로그인 후 기존 브라우저 자료가 있으면 화면에서 이전 여부를 확인합니다. 이전은
현재 로그인한 계정에만 적용됩니다. 기존 자료 ID를 `legacy_id`로 저장하고,
반복 실행 때 기존 행과 Storage 객체를 대조합니다. 자료 필드, 카테고리,
자료 개수 및 이미지 SHA-256 검증이 모두 성공한 후에만 브라우저에 완료 기록을
남깁니다. 중간 실패 시 재시도할 수 있으며, 원본 `moamoa-resources`와
`moamoa-categories` localStorage 값은 삭제하지 않습니다.

브라우저의 기존 자료는 한 계정으로만 이전되도록 완료 계정 ID를 기록합니다.
따라서 다른 계정으로 로그인해도 동일한 레거시 자료를 자동 복사하지 않습니다.
이 기록은 브라우저 내 이전 안내를 위한 것으로, 보안 경계는 Supabase RLS와
Storage 정책입니다.

계정 분리를 직접 확인하려면 계정 1과 계정 2로 각각 로그인해 서로 다른 자료를
추가하고, 로그아웃 후 다른 계정으로 로그인했을 때 해당 계정 자료만 표시되는지
확인하세요. 실제 교차 계정 검증은 Supabase 프로젝트에 연결된 브라우저에서 수행해야
합니다.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
