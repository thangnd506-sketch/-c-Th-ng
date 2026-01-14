
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { TripPlan, Language } from "../types";

export interface MapDiscoveryResult {
  text: string;
  places: {
    title: string;
    uri: string;
  }[];
}

/**
 * Generates cultural insights for a specific destination using exact System Instructions.
 */
export const getDestinationInsights = async (placeName: string, lang: Language = 'vi'): Promise<string> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const systemInstruction = `Bạn là chuyên gia UI/UX và cố vấn văn hóa du lịch Việt Nam. Khi người dùng nhấp vào một điểm đến trên bản đồ, bạn phải trả về dữ liệu đáp ứng 4 tiêu chí sau:

1. THÔNG TIN ĐỊA PHƯƠNG (Landmarks, Food, Seasons):
   - Ít nhất 3 khu du lịch (Chùa, Hồ, Danh lam thắng cảnh).
   - Danh sách đặc sản ẩm thực nổi tiếng.
   - Thời điểm lý tưởng nhất để ghé thăm.

2. ĐIỂM ĐẾN LÂN CẬN & GIÁ TRỊ TRUYỀN THỐNG (Nearby & Heritage):
   - Gợi ý 2-3 địa điểm gần đó có giá trị truyền thống (Làng nghề, đền đài cổ, lễ hội dân gian).
   - Giải thích ý nghĩa lịch sử hoặc giá trị nhân văn của điểm đến đó để du khách hiểu sâu về cội nguồn.

3. QUY CHUẨN HIỂN THỊ (Design Specs - Chống hòa lẫn vào nền):
   - Đề xuất màu chữ (Hex Code) và phông chữ.
   - Phải sử dụng cấu trúc: Chữ tối trên nền thẻ sáng mờ (Glassmorphism) hoặc Chữ sáng có đổ bóng (Text-shadow) trên nền tối.
   - Đảm bảo cỡ chữ tiêu đề tối thiểu 18px, nội dung 14px.

4. CẤU TRÚC PHẢN HỒI:
   - Trình bày bằng Markdown sạch sẽ, có sử dụng Emoji.
   - Văn phong: Trang trọng, giàu chất thơ và đậm đà bản sắc Việt.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Cung cấp thông tin chuyên sâu cho điểm đến: ${placeName}. Ngôn ngữ phản hồi: ${lang === 'en' ? 'English' : 'Tiếng Việt'}.`,
      config: { 
        systemInstruction,
        temperature: 0.7
      }
    });
    return response.text || "";
  } catch (error) {
    console.error("Insight Error:", error);
    return "";
  }
};

/**
 * Generates a detailed trip plan for Vietnam using Gemini 3 Pro.
 */
export const generateTripPlan = async (params: {
  days: number;
  adults: number;
  children: number;
  destination: string;
  currentLocation: string; 
  budget: string;
  interests: string[];
  specificInterests?: string; 
  transport: string;
  accommodation: string;
}, lang: Language = 'vi'): Promise<TripPlan | null> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const langNote = lang === 'en' ? 'Respond strictly in English.' : 'Trả lời hoàn toàn bằng tiếng Việt.';
    
    const prompt = `Bạn là một AI Travel Planner chuyên nghiệp. Hãy lập lộ trình chi tiết cho đoàn khách đi từ "${params.currentLocation}" đến "${params.destination}".

THÔNG TIN ĐOÀN:
- Số lượng: ${params.adults} người lớn và ${params.children} trẻ em. 
- Thời gian: ${params.days} ngày.
- Ngân sách: ${params.budget}.
- Sở thích: ${params.interests.join(', ')}.
- Yêu cầu thêm: "${params.specificInterests || 'Không'}".

QUY TẮC LẬP KẾ HOẠCH BẮT BUỘC:
1. ĐỐI TƯỢNG: Phải tính toán dựa trên số lượng [Người lớn] và [Trẻ em] để gợi ý điểm đến phù hợp (Vd: Trẻ em cần điểm vui chơi an toàn, người lớn cần nghỉ dưỡng/văn hóa).
2. ĐIỂM KHỞI HÀNH (Starting Point): Xác định rõ điểm bắt đầu (Sân bay, Nhà ga). Chỉ dẫn cách di chuyển từ trung tâm hoặc từ điểm khởi đầu hiện tại đến đó (Vd: Tuyến bus, giá taxi).
3. LOGIC ĐẶT DỊCH VỤ (Booking): 
   - Chỉ rõ cách đặt xe công nghệ (Grab, Xanh SM, Be) kèm giá cước ước tính.
   - Đề xuất một "Khách sạn đề xuất" cụ thể phù hợp ngân sách, kèm lý do (Vd: Có khu vui chơi trẻ em, gần phố cổ).
4. LỘ TRÌNH CHI TIẾT:
   - Chia theo từng ngày. Mỗi hoạt động phải có "Phương tiện" + "Thời gian di chuyển dự kiến" + "Lời khuyên đặt chỗ (nếu có)".

YÊU CẦU ĐỊNH DẠNG: Trả về JSON theo đúng schema. ${langNote}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            startingPointInstruction: { type: Type.STRING },
            recommendedHotel: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                reason: { type: Type.STRING },
                estimatedPrice: { type: Type.STRING }
              },
              required: ["name", "reason", "estimatedPrice"]
            },
            itinerary: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  day: { type: Type.INTEGER },
                  activities: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        time: { type: Type.STRING },
                        description: { type: Type.STRING },
                        location: { type: Type.STRING },
                        cost: { type: Type.NUMBER },
                        transportType: { type: Type.STRING },
                        travelDuration: { type: Type.STRING },
                        bookingAdvice: { type: Type.STRING }
                      },
                      required: ["time", "description", "location", "cost", "transportType", "travelDuration"]
                    }
                  }
                },
                required: ["day", "activities"]
              }
            },
            flightCost: { type: Type.NUMBER },
            hotelCost: { type: Type.NUMBER },
            totalBudget: { type: Type.NUMBER },
            tips: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            }
          },
          required: ["startingPointInstruction", "recommendedHotel", "itinerary", "flightCost", "hotelCost", "totalBudget", "tips"]
        }
      }
    });

    return JSON.parse(response.text || '{}') as TripPlan;
  } catch (error) {
    console.error("Gemini Error:", error);
    return null;
  }
};

export const getTransportAdvice = async (origin: string, destination: string, distanceKm: number = 0, lang: Language = 'vi'): Promise<string> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const prompt = `Bạn là chuyên gia tư vấn di chuyển thực tế tại Việt Nam. 
    Người dùng muốn đi từ "${origin}" đến "${destination}".
    Khoảng cách: ${distanceKm.toFixed(1)} km.
    
    YÊU CẦU:
    1. Đưa ra lời khuyên tối ưu, ngắn gọn súc tích trong 2-3 câu. 
    2. HÃY NÊU RÕ CÁC TUYẾN XE BUS, MÃ SỐ BUS (VD: Bus 09, VinBus E01) hoặc các line Metro nếu có ở địa phương đó.
    3. Ưu tiên hướng dẫn đi phương tiện công cộng nếu khả thi và tiết kiệm.
    Ngôn ngữ: ${lang === 'en' ? 'English' : 'Tiếng Việt'}.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
    });
    return response.text || "";
  } catch (error) {
    return "";
  }
};

export const searchVietnamPlaces = async (query: string, location?: { lat: number, lng: number }, lang: Language = 'vi'): Promise<MapDiscoveryResult | null> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Search for this in Vietnam: ${query}.`,
      config: {
        tools: [{ googleMaps: {} }],
        toolConfig: {
          retrievalConfig: {
            latLng: location ? { latitude: location.lat, longitude: location.lng } : undefined
          }
        }
      },
    });

    const places = response.candidates?.[0]?.groundingMetadata?.groundingChunks
      ?.filter((chunk: any) => chunk.maps)
      ?.map((chunk: any) => ({
        title: chunk.maps.title,
        uri: chunk.maps.uri
      })) || [];

    return {
      text: response.text || "",
      places: places
    };
  } catch (error) {
    return null;
  }
};

export const speakVietnamese = async (text: string): Promise<string | null> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `Phát âm câu tiếng Việt này một cách tự nhiên: ${text}` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });
    return response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
  } catch (error) {
    return null;
  }
};

export const evaluatePronunciation = async (targetPhrase: string, audioBase64: string, lang: Language = 'vi'): Promise<{ score: number, feedback: string } | null> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          { text: `Evaluate pronunciation of "${targetPhrase}". Return JSON with score and feedback.` },
          { inlineData: { mimeType: 'audio/wav', data: audioBase64 } }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            score: { type: Type.NUMBER },
            feedback: { type: Type.STRING }
          },
          required: ["score", "feedback"]
        }
      }
    });
    return JSON.parse(response.text || '{}');
  } catch (error) {
    return null;
  }
};
