export interface Resource {
  id: string;
  title: string;
  description: string;
  url: string;
  category: string;
  categoryId?: string;
  type: string;
  favorite: boolean;
  image?: string;
  imagePath?: string | null;
  documentName?: string | null;
  documentExtension?: string | null;
  documentSize?: number | null;
  documentPath?: string | null;
}

export const initialResources: Resource[] = [
  {
    id: "1",
    title: "경영학 자료 정리",
    description: "팀 프로젝트에 필요한 경영학 기초 자료",
    url: "",
    category: "팀플 자료",
    type: "DOCUMENT",
    favorite: false,
    image: "",
  },
  {
    id: "2",
    title: "SQLD 공부 자료",
    description: "SQLD 시험 준비를 위한 참고 사이트",
    url: "",
    category: "개별자료",
    type: "LINK",
    favorite: true,
    image: "",
  },
  {
    id: "3",
    title: "새로운 서비스 아이디어",
    description: "나중에 발전시키고 싶은 서비스 아이디어",
    url: "",
    category: "아이디어",
    type: "IDEA",
    favorite: false,
    image: "",
  },
];
