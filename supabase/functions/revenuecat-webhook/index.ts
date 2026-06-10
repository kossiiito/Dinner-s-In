import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

serve(async (req) => {
  // 1. Взимаме нашата тайна парола, която запазихме в Supabase
  const WEBHOOK_SECRET = Deno.env.get('REVENUECAT_WEBHOOK_SECRET')

  // 2. Проверяваме дали съобщението има правилната парола (Authorization header)
  const authHeader = req.headers.get('Authorization')
  
  // Ако паролата не съвпада, отхвърляме заявката (защита от хакери)
  if (authHeader !== `Bearer ${WEBHOOK_SECRET}`) {
    return new Response('Unauthorized', { status: 401 })
  }

  try {
    // 3. Четем данните от RevenueCat (напр. кой потребител какъв абонамент е купил)
    const body = await req.json()
    console.log('Успешно получен Webhook от RevenueCat:', body)

    // TODO: Тук на по-късен етап ще напишем кода, който обновява таблицата с потребители в базата данни!

    // 4. Връщаме отговор "200 OK" на RevenueCat, за да знаят, че всичко е наред
    return new Response(JSON.stringify({ success: true }), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    })
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 400 })
  }
})